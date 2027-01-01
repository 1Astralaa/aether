mod account;
mod achievements;
mod app_types;
mod art;
mod binary;
mod downloads;
pub mod guides;
pub mod news;
pub mod post_body;
pub mod posts;
mod owned;
mod page;
pub mod shop;
mod vdf;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use indexmap::IndexMap;

use self::account::{SteamPlaytime, find_account, find_people, read_playtimes};
pub use self::achievements::sha1_hex;
use self::achievements::{find_records, picture_file, read_achievements};
#[cfg(any(test, feature = "testing"))]
pub(crate) use self::app_types::file_number;
use self::app_types::{read_all_makers, read_all_tags, read_app_type, read_install_size, read_makers, read_tags};
use self::art::{Art, find_art};
use self::downloads::{SteamLog, Writes, needs_update, read_download};
pub use self::news::NEWS;
use self::owned::{folder_name, owned_games, read_key, steam_id};
use self::page::read_saved_page;
pub use self::shop::FEED;
use self::vdf::{Entry, Group, read_vdf};
use super::files::{folder_key, inside, is_on_this_pc, names_in};
use super::registry::{self, Root};
use super::{AccountAsk, AchievementRecord, AccountSource, FoundDownload, FoundFinished, FoundGame, OwnedGame, Person, Program, StoreAdapter, StoreScan, Times, Uninstaller};
use crate::database::Database;
use crate::makers::Makers;
use crate::programs::{StoreWindow, Written, written_by};
use crate::shared::{Achievement, GameDetails, GameKind, StoreId};
use crate::turns::{each, lock};
use crate::{Error, Result, time};

const FULLY_INSTALLED: i64 = 4;
/// How many games to look up at once.
const AT_ONCE: usize = 8;

fn is_app_id(id: &str) -> bool {
    (1..=10).contains(&id.len()) && !id.starts_with('0') && id.bytes().all(|c| c.is_ascii_digit())
}

/// Only used when Steam's own record of what something is can't be read.
fn has_tool_name(name: &str) -> bool {
    ["Steamworks Common Redistributables", "Steam Linux Runtime", "Proton"]
        .iter()
        .any(|tool| name.strip_prefix(tool).is_some_and(|rest| !rest.starts_with(|c: char| c.is_alphanumeric() || c == '_')))
}

fn manifests_in(steamapps: &Path) -> Result<Vec<String>> {
    let is_manifest = |name: &String| {
        let id = name.to_lowercase();
        id.strip_prefix("appmanifest_").and_then(|rest| rest.strip_suffix(".acf")).is_some_and(|id| !id.is_empty() && id.bytes().all(|c| c.is_ascii_digit()))
    };
    Ok(names_in(steamapps)?.into_iter().filter(is_manifest).collect())
}

/// Reads one record, with the parts it must have. Fails if one is missing.
fn read_app(file: &Path) -> Result<(Group, String, String)> {
    const DAMAGED: Error = Error::Other("Something is missing.");
    let app = read_vdf(file)?.group("appstate").cloned().ok_or(DAMAGED)?;
    let store_id = app.text("appid").filter(|id| is_app_id(id)).ok_or(DAMAGED)?.to_owned();
    let name = app.text("name").filter(|name| !name.is_empty()).ok_or(DAMAGED)?.to_owned();
    Ok((app, store_id, name))
}

/// Reads where Steam is installed from the Windows registry. None if Steam isn't there.
fn locate_steam() -> Option<PathBuf> {
    let places = [(Root::CurrentUser, "Software\\Valve\\Steam", "SteamPath"), (Root::ThisPc, "SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath")];
    // Steam writes the path with either kind of slash.
    places.iter().find_map(|(root, key, name)| registry::value(*root, key, name)).map(|path| path.replace('/', std::path::MAIN_SEPARATOR_STR).into())
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Shown(GameKind),
    Tool,
}

#[derive(Default)]
struct Watching {
    log: Option<SteamLog>,
    writes: Writes,
    /// The last good look at each download, for when Steam is in the middle of writing its file.
    last: IndexMap<PathBuf, Option<FoundDownload>>,
}

fn log_in(steam_folder: &Path) -> SteamLog {
    SteamLog::new(steam_folder.join("logs").join("content_log.txt"))
}

type CountWrites = Box<dyn Fn(&Path) -> Option<Written> + Send + Sync>;

pub struct SteamAdapter {
    locate: Box<dyn Fn() -> Option<PathBuf> + Send + Sync>,
    /// How much a program has written since it started.
    written_by: CountWrites,
    /// Remembers how far each download had got, for when Aether closes in the middle of one, such as to update.
    db: Database,
    found: Mutex<Option<PathBuf>>,
    /// What each app is never changes, so it's only looked up once.
    kinds: Mutex<HashMap<String, Kind>>,
    watching: Mutex<Watching>,
    finished: Mutex<Option<SteamLog>>,
}

impl SteamAdapter {
    pub fn new(locate: Box<dyn Fn() -> Option<PathBuf> + Send + Sync>) -> Self {
        Self::counting(locate, Box::new(written_by), Database::unavailable())
    }

    fn counting(locate: Box<dyn Fn() -> Option<PathBuf> + Send + Sync>, written_by: CountWrites, db: Database) -> Self {
        Self { locate, written_by, db, found: Mutex::default(), kinds: Mutex::default(), watching: Mutex::default(), finished: Mutex::default() }
    }

    pub fn on_this_pc(db: Database) -> Self {
        Self::counting(Box::new(locate_steam), Box::new(written_by), db)
    }

    /// Where Steam is, or None if it isn't on this PC. Only looked up until it's found, because downloads are checked often.
    fn steam_folder(&self) -> Option<PathBuf> {
        let mut found = lock(&self.found);
        if found.is_none() {
            *found = (self.locate)().filter(|folder| folder.to_str().is_some_and(is_on_this_pc));
        }
        found.clone()
    }

    /// None, with a note in `problems`, when Steam's times are there but can't be read.
    fn playtimes(steam_folder: &Path, problems: &mut Vec<String>) -> HashMap<String, SteamPlaytime> {
        let Some(account) = find_account(steam_folder) else { return HashMap::new() };
        read_playtimes(steam_folder, &account, time::now()).unwrap_or_else(|_| {
            problems.push("Steam’s record of your playtime couldn’t be read, so times are missing. Open Steam once, then scan again.".into());
            HashMap::new()
        })
    }

    /// Steam can keep games on several drives. Its own folder always counts, even if the list is damaged.
    fn library_folders(steam_folder: &Path, problems: &mut Vec<String>) -> Vec<PathBuf> {
        let mut folders = IndexMap::from([(folder_key(&steam_folder.to_string_lossy()), steam_folder.to_owned())]);
        let list = read_vdf(&steam_folder.join("steamapps").join("libraryfolders.vdf"));
        if list.is_err() {
            problems.push("Steam’s list of drives couldn’t be read, so games on other drives may be missing. Open Steam once, then scan again.".into());
        }
        for (name, entry) in list.iter().filter_map(|list| list.group("libraryfolders")).flat_map(|list| &list.0) {
            if name.is_empty() || !name.bytes().all(|c| c.is_ascii_digit()) {
                continue;
            }
            // Older versions of Steam wrote the path on its own, without a group around it.
            let folder = match entry {
                Entry::Text(folder) => Some(folder.as_str()),
                Entry::Group(entry) => entry.text("path"),
            };
            let Some(folder) = folder.filter(|folder| !folder.is_empty()) else { continue };
            if is_on_this_pc(folder) {
                folders.entry(folder_key(folder)).or_insert_with(|| folder.into());
            } else {
                problems.push(format!("Skipped {folder}, because it isn’t on this PC."));
            }
        }
        folders.into_values().collect()
    }

    fn games_in(&self, folder: &Path, steam_folder: &Path, problems: &mut Vec<String>) -> Vec<FoundGame> {
        let steamapps = folder.join("steamapps");
        let Ok(files) = manifests_in(&steamapps) else {
            problems.push(format!("{} couldn’t be opened. If it’s on another drive, connect the drive and scan again.", folder.display()));
            return Vec::new();
        };
        let read = each(&files, AT_ONCE, |name| self.read_game(&steamapps.join(name), steam_folder));
        let mut games = Vec::new();
        for (name, game) in files.iter().zip(read) {
            match game {
                Ok(game) => games.extend(game),
                Err(_) => problems.push(format!("Skipped {name}, because it’s damaged or in use. Try scanning again.")),
            }
        }
        games
    }

    /// None for tools and for games that haven't finished installing.
    fn read_game(&self, file: &Path, steam_folder: &Path) -> Result<Option<FoundGame>> {
        let (app, store_id, name) = read_app(file)?;
        if app.whole("stateflags").unwrap_or(0) & FULLY_INSTALLED == 0 {
            return Ok(None);
        }
        let Kind::Shown(kind) = self.kind_of(&store_id, &name, steam_folder) else { return Ok(None) };
        let Art { cover_file, hero_file } = find_art(steam_folder, &store_id);
        let folder = app.text("installdir").and_then(|name| inside(&file.parent()?.join("common"), name));
        Ok(Some(FoundGame {
            folder,
            size_bytes: app.whole("sizeondisk").filter(|size| *size > 0).map(|size| size as u64),
            last_played: app.whole("lastplayed").filter(|at| *at > 0).and_then(|at| time::iso(at.checked_mul(1000)?)),
            cover_file,
            hero_file,
            ..FoundGame::new(store_id, name, kind)
        }))
    }

    fn kind_of(&self, store_id: &str, name: &str, steam_folder: &Path) -> Kind {
        if let Some(known) = lock(&self.kinds).get(store_id) {
            return *known;
        }
        let Some(kind) = store_id.parse().ok().and_then(|id| read_app_type(steam_folder, id)) else {
            return if has_tool_name(name) { Kind::Tool } else { Kind::Shown(GameKind::Game) };
        };
        let kind = match kind.as_str() {
            "application" => Kind::Shown(GameKind::App),
            "tool" | "config" => Kind::Tool,
            _ => Kind::Shown(GameKind::Game),
        };
        lock(&self.kinds).insert(store_id.to_owned(), kind);
        kind
    }

    fn download_from(&self, file: &Path, steamapps: &Path, steam_folder: &Path, log: &SteamLog, writes: &Writes) -> Result<Option<FoundDownload>> {
        let (app, store_id, name) = read_app(file)?;
        let Some(download) = read_download(&app, &store_id, steamapps, log, writes, time::now()) else { return Ok(None) };
        if self.kind_of(&store_id, &name, steam_folder) == Kind::Tool {
            return Ok(None);
        }
        Ok(Some(FoundDownload {
            cover_file: find_art(steam_folder, &store_id).cover_file,
            store_id,
            name,
            status: download.status,
            update: download.update,
            total_bytes: download.total_bytes,
            done_bytes: download.done_bytes,
            estimated: download.estimated,
            speed: download.speed,
        }))
    }
}

/// Steam writes the last time played in two places, and either can be behind.
fn with_playtime(game: FoundGame, times: Option<&SteamPlaytime>) -> FoundGame {
    let Some(times) = times else { return game };
    let last = game.last_played.as_deref().and_then(time::parse).unwrap_or(0).max(times.last_played * 1000);
    FoundGame { minutes_played: times.minutes, minutes_two_weeks: times.minutes_two_weeks, last_played: (last > 0).then(|| time::iso(last)).flatten(), ..game }
}

impl StoreAdapter for SteamAdapter {
    fn id(&self) -> StoreId {
        StoreId::Steam
    }

    fn scan(&self) -> Result<StoreScan> {
        // Looked up again each time, in case Steam has moved.
        *lock(&self.found) = None;
        let Some(steam_folder) = self.steam_folder() else { return Ok(StoreScan::default()) };
        let mut problems = Vec::new();
        let playtimes = Self::playtimes(&steam_folder, &mut problems);
        let mut games = IndexMap::new();
        for folder in Self::library_folders(&steam_folder, &mut problems) {
            for game in self.games_in(&folder, &steam_folder, &mut problems) {
                let times = playtimes.get(&game.store_id);
                games.entry(game.store_id.clone()).or_insert_with(|| with_playtime(game, times));
            }
        }
        Ok(StoreScan { found: true, games: games.into_values().collect(), problems, ..StoreScan::default() })
    }

    fn launch_address(&self, store_id: &str) -> Option<Result<String>> {
        Some(if is_app_id(store_id) { Ok(format!("steam://rungameid/{store_id}")) } else { Err(Error::Other("Not a Steam app id.")) })
    }

    fn install_address(&self, store_id: &str) -> Option<Result<String>> {
        Some(if is_app_id(store_id) { Ok(format!("steam://install/{store_id}")) } else { Err(Error::Other("Not a Steam app id.")) })
    }

    /// Steam's own way in for addresses, with the option that asks it to stay in the background.
    /// Steam still asks where to put the game, and there is no supported way round that.
    fn install_program(&self, store_id: &str) -> Option<Program> {
        let address = self.install_address(store_id)?.ok()?;
        let folder = self.steam_folder()?;
        let file = folder.join("steam.exe");
        file.is_file().then(|| Program { file, options: vec!["-silent".into(), "--".into(), address], folder: Some(folder) })
    }

    /// Steam asks the owner first.
    fn uninstaller(&self, store_id: &str) -> Option<Uninstaller> {
        is_app_id(store_id).then(|| Uninstaller::Address(format!("steam://uninstall/{store_id}")))
    }

    /// `-silent` alone doesn't keep it closed: in December 2026, Steam still opened it to ask about an install.
    fn main_window(&self) -> Option<StoreWindow> {
        Some(StoreWindow { title: "Steam", folder: self.steam_folder()?, programs: &["steam.exe", "steamwebhelper.exe"] })
    }

    fn details(&self, store_id: &str, account_id: Option<&str>) -> Option<Result<GameDetails>> {
        let Some(steam_folder) = self.steam_folder().filter(|_| is_app_id(store_id)) else {
            return Some(Err(Error::Other("Not a game Steam has here.")));
        };
        let account = account_id.and_then(folder_name).or_else(|| find_account(&steam_folder));
        let page = read_saved_page(&steam_folder, account.as_deref(), store_id);
        let achievements = read_achievements(&steam_folder, account.as_deref(), store_id, &page.rarity);
        let problem = achievements.is_err().then(|| "Steam’s record of your achievements couldn’t be read. It may be in use, so close this page and open it again.".into());
        let install_size = store_id.parse().ok().and_then(|id| read_install_size(&steam_folder, id));
        let tags = store_id.parse().map(|id| read_tags(&steam_folder, id)).unwrap_or_default();
        // Steam only saves the page once it has been opened, but keeps the other record for every game.
        let makers = page.makers.or(store_id.parse().map(|id| read_makers(&steam_folder, id)).unwrap_or_default());
        Some(Ok(GameDetails { about: page.about, developers: makers.developers, publishers: makers.publishers, achievements: achievements.unwrap_or(None), achievements_of: None, install_size, tags, problem }))
    }

    fn tags(&self, store_ids: &[&str]) -> HashMap<String, Vec<&'static str>> {
        let Some(steam_folder) = self.steam_folder() else { return HashMap::new() };
        let ids = store_ids.iter().filter(|id| is_app_id(id)).filter_map(|id| id.parse().ok());
        read_all_tags(&steam_folder, ids).into_iter().map(|(id, tags)| (id.to_string(), tags)).collect()
    }

    fn makers(&self, store_ids: &[&str]) -> HashMap<String, Makers> {
        let Some(steam_folder) = self.steam_folder() else { return HashMap::new() };
        let ids = store_ids.iter().filter(|id| is_app_id(id)).filter_map(|id| id.parse().ok());
        read_all_makers(&steam_folder, ids).into_iter().map(|(id, makers)| (id.to_string(), makers)).collect()
    }

    fn achievement_picture(&self, store_id: &str, picture: &str) -> Option<PathBuf> {
        picture_file(&self.steam_folder().filter(|_| is_app_id(store_id))?, store_id, picture)
    }

    fn achievement_records(&self) -> Vec<AchievementRecord> {
        self.steam_folder().map(|folder| find_records(&folder)).unwrap_or_default()
    }

    fn unlocked(&self, record: &AchievementRecord) -> Result<Vec<Achievement>> {
        let steam_folder = self.steam_folder().ok_or(Error::Missing)?;
        let name = record.file.file_name().and_then(|name| name.to_str());
        let account = name.and_then(|name| name.strip_prefix("UserGameStats_")?.split('_').next()).ok_or(Error::Missing)?;
        let achievements = read_achievements(&steam_folder, Some(account), &record.store_id, &HashMap::new())?;
        Ok(achievements.into_iter().flatten().filter(|one| one.unlocked).collect())
    }

    fn downloads(&self) -> Vec<FoundDownload> {
        let Some(steam_folder) = self.steam_folder() else { return Vec::new() };
        let mut watching = lock(&self.watching);
        let Watching { log, writes, last } = &mut *watching;
        let log = log.get_or_insert_with(|| {
            *writes = Writes::saved(&self.db);
            log_in(&steam_folder)
        });
        log.update();
        let is_new = writes.update((self.written_by)(&steam_folder.join("steam.exe")), log, time::now());
        if is_new {
            writes.save(&self.db, log);
        }

        let mut seen = IndexMap::new();
        // Anything skipped here is already explained by `scan`.
        for folder in Self::library_folders(&steam_folder, &mut Vec::new()) {
            let steamapps = folder.join("steamapps");
            for name in manifests_in(&steamapps).unwrap_or_default() {
                let file = steamapps.join(name);
                let download = self.download_from(&file, &steamapps, &steam_folder, log, writes).unwrap_or_else(|_| last.get(&file).cloned().flatten());
                seen.insert(file, download);
            }
        }
        *last = seen;
        last.values().flatten().cloned().collect()
    }

    fn finished_downloads(&self, since: i64) -> Vec<FoundFinished> {
        let Some(steam_folder) = self.steam_folder() else { return Vec::new() };
        let found: Vec<_> = {
            // A log of its own, because the other one has to be read together with how much Steam has written.
            let mut log = lock(&self.finished);
            let log = log.get_or_insert_with(|| log_in(&steam_folder));
            log.update();
            log.finished(since).cloned().collect()
        };
        if found.is_empty() {
            return Vec::new();
        }
        let folders = Self::library_folders(&steam_folder, &mut Vec::new());
        let name_of = |id: &str| folders.iter().find_map(|folder| read_app(&folder.join("steamapps").join(format!("appmanifest_{id}.acf"))).ok()).map(|(_, _, name)| name);
        found
            .into_iter()
            .filter_map(|one| {
                // It may have been uninstalled since.
                let name = name_of(&one.app).or(one.folder).unwrap_or_else(|| "A game from Steam".into());
                let is_shown = self.kind_of(&one.app, &name, &steam_folder) != Kind::Tool;
                is_shown.then(|| FoundFinished { cover_file: find_art(&steam_folder, &one.app).cover_file, store_id: one.app, name, update: one.update, total_bytes: Some(one.bytes), at: one.at })
            })
            .collect()
    }

    fn waiting_updates(&self) -> Vec<String> {
        let Some(steam_folder) = self.steam_folder() else { return Vec::new() };
        let mut apps = Vec::new();
        for folder in Self::library_folders(&steam_folder, &mut Vec::new()) {
            let steamapps = folder.join("steamapps");
            apps.extend(manifests_in(&steamapps).unwrap_or_default().into_iter().filter_map(|name| read_app(&steamapps.join(name)).ok()));
        }
        // The log that `downloads` reads has to be read together with how much Steam has written, so this shares the other one.
        let mut log = lock(&self.finished);
        let log = log.get_or_insert_with(|| log_in(&steam_folder));
        log.update();
        apps.retain(|(app, store_id, name)| needs_update(app, store_id, log) && self.kind_of(store_id, name, &steam_folder) != Kind::Tool);
        apps.into_iter().map(|(_, store_id, _)| store_id).collect()
    }

    fn downloads_address(&self) -> Option<&'static str> {
        Some("steam://open/downloads")
    }

    fn account(&self) -> Option<&dyn AccountSource> {
        Some(self)
    }

    fn describe_owned(&self, games: &[OwnedGame]) -> Vec<FoundGame> {
        let steam_folder = self.steam_folder();
        let described = each(games, AT_ONCE, |game| {
            let (kind, art) = match &steam_folder {
                Some(folder) => (self.kind_of(&game.store_id, &game.name, folder), find_art(folder, &game.store_id)),
                None => (Kind::Shown(GameKind::Game), Art::default()),
            };
            let Kind::Shown(kind) = kind else { return None };
            Some(FoundGame {
                minutes_played: game.minutes_played,
                minutes_two_weeks: game.minutes_two_weeks,
                last_played: game.last_played.clone(),
                cover_file: art.cover_file,
                hero_file: art.hero_file,
                ..FoundGame::new(&game.store_id, &game.name, kind)
            })
        });
        described.into_iter().flatten().collect()
    }
}

impl AccountSource for SteamAdapter {
    fn key_page(&self) -> &'static str {
        "https://steamcommunity.com/dev/apikey"
    }

    fn read_key(&self, pasted: &str) -> Result<String> {
        read_key(pasted)
    }

    fn people(&self) -> Vec<Person> {
        self.steam_folder().map(|folder| find_people(&folder)).unwrap_or_default()
    }

    fn times(&self, account_id: &str) -> HashMap<String, Times> {
        let read = || read_playtimes(&self.steam_folder()?, &folder_name(account_id)?, time::now()).ok();
        let times = |played: SteamPlaytime| Times {
            minutes: played.minutes,
            minutes_two_weeks: played.minutes_two_weeks,
            last_played: (played.last_played > 0).then(|| time::iso(played.last_played * 1000)).flatten(),
        };
        read().unwrap_or_default().into_iter().map(|(id, played)| (id, times(played))).collect()
    }

    fn find_account_id(&self) -> Result<String> {
        self.steam_folder()
            .and_then(|folder| steam_id(&find_account(&folder)?))
            .ok_or_else(|| Error::Account("Aether couldn’t tell which Steam account you use. Open Steam on this PC and sign in, then try again.".into()))
    }

    fn owned_games(&self, ask: AccountAsk, key: &str, account_id: &str) -> Result<Vec<OwnedGame>> {
        owned_games(ask, key, account_id)
    }
}

#[cfg(test)]
mod tests;
