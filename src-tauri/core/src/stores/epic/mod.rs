mod downloads;
pub mod news;
pub mod shop;

use self::downloads::EpicLog;
pub use self::news::NEWS;
pub use self::shop::FEED;

use std::collections::{HashMap, HashSet};
use std::env;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

use indexmap::IndexMap;
use regex::Regex;
use serde_json::Value;

use crate::json::{at, list, text, whole};
use crate::makers::Makers;
use crate::shared::{GameKind, StoreId};
use crate::stores::files::{inside, is_on_this_pc, names_in, read_text};
use crate::stores::steam::sha1_hex;
use crate::stores::{FoundDownload, FoundFinished, FoundGame, StoreAdapter, StoreScan, Uninstaller};
use crate::turns::lock;
use crate::{Error, Result, time};

/// Where Epic's launchers keep their records. Either can be missing.
pub struct EpicFolders {
    /// The launcher from late 2026 onwards: %LOCALAPPDATA%\com.epicgames.eglv2
    pub current: Option<PathBuf>,
    /// The one before it: %PROGRAMDATA%\Epic\EpicGamesLauncher\Data\Manifests
    pub older: Option<PathBuf>,
}

impl EpicFolders {
    pub fn on_this_pc() -> Self {
        let folder = |name: &str| env::var_os(name).map(PathBuf::from);
        Self {
            current: folder("LOCALAPPDATA").map(|local| local.join("com.epicgames.eglv2")),
            older: folder("PROGRAMDATA").map(|data| data.join("Epic").join("EpicGamesLauncher").join("Data").join("Manifests")),
        }
    }
}

struct EpicGame {
    /// Epic's three names for a game. Its launcher needs all of them.
    app: String,
    namespace: String,
    item: String,
    game: FoundGame,
}

fn is_id(id: &str) -> bool {
    static ID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[A-Za-z0-9_.-]{1,128}$").unwrap());
    ID.is_match(id)
}

/// Such as Unreal Engine, which Epic lists next to games.
fn kind_from(categories: &[String]) -> GameKind {
    if categories.is_empty() || categories.iter().any(|category| category == "games") { GameKind::Game } else { GameKind::App }
}

/// Epic's launchers write down each game they install. Neither format is documented. The newer one was
/// checked against real files in December 2026.
pub struct EpicAdapter {
    folders: EpicFolders,
    addresses: Mutex<HashMap<String, String>>,
    /// The games that the newer launcher installed. Only that one is known to remove a game when asked.
    removable: Mutex<HashSet<String>>,
    log: Mutex<Option<EpicLog>>,
}

impl EpicAdapter {
    pub fn new(folders: EpicFolders) -> Self {
        Self { folders, addresses: Mutex::default(), removable: Mutex::default(), log: Mutex::default() }
    }

    /// Everything in the owner's Epic library, from the list Epic's launcher keeps for itself. It has never documented the
    /// file. Also says whether that is all of it, because one that couldn't be understood would be missing.
    fn read_library(&self, problems: &mut Vec<String>) -> (Vec<EpicGame>, bool) {
        let Some(current) = self.folders.current.as_deref() else { return (Vec::new(), false) };
        let mut damaged = false;
        let mut newest: Option<(u64, Value)> = None;
        let accounts = current.join("cache").join("prod").join("account");
        // One for each account that has used Epic here. The launcher keeps writing to the one that is signed in.
        for account in names_in(&accounts).unwrap_or_default() {
            match read_text(&accounts.join(account).join("library-cache.json")).and_then(|text| Ok(serde_json::from_str::<Value>(&text)?)) {
                Ok(library) => {
                    let when = whole(at(&library, "/cachedAt")).unwrap_or(0);
                    if newest.as_ref().is_none_or(|(latest, _)| when > *latest) {
                        newest = Some((when, library));
                    }
                }
                Err(Error::Missing) => {}
                Err(_) => damaged = true,
            }
        }
        let mut games = Vec::new();
        if let Some((_, library)) = &newest {
            let (catalogue, pictures) = (catalogue(current), pictures(&current.join("images")));
            damaged |= !at(library, "/items").is_array();
            for entry in list(library, "/items") {
                match read_owned(entry, &catalogue, &pictures) {
                    Ok(game) => games.extend(game),
                    Err(_) => damaged = true,
                }
            }
        }
        if damaged {
            problems.push("Epic’s list of the games you own couldn’t all be read, so one you haven’t installed may be missing. Open Epic once, then scan again.".into());
        }
        (games, newest.is_some() && !damaged)
    }

    /// What Epic's launcher calls a game from the last scan.
    fn address(&self, store_id: &str) -> Result<String> {
        lock(&self.addresses).get(store_id).cloned().ok_or(Error::Other("Not a game Epic has here."))
    }

    /// None if this launcher isn't on this PC.
    fn read_current(&self, problems: &mut Vec<String>) -> Option<Vec<EpicGame>> {
        let current = self.folders.current.as_deref()?;
        let lines = match read_text(&current.join("installations.jsonl")) {
            Ok(lines) => lines,
            Err(Error::Missing) => return None,
            Err(_) => {
                problems.push("Epic’s list of games couldn’t be read. Open Epic once, then scan again.".into());
                return Some(Vec::new());
            }
        };
        let (latest, damaged) = latest_installations(&lines);
        if damaged {
            problems.push("Part of Epic’s list of games is damaged or in use, so a game may be missing. Try scanning again.".into());
        }

        // Epic's saved names and pictures. Without them a game still shows, named after its folder.
        let catalogue = catalogue(current);
        let pictures = pictures(&current.join("images"));
        Some(latest.values().filter_map(|entry| read_installation(entry, &catalogue, &pictures)).collect())
    }

    fn read_older(&self, problems: &mut Vec<String>) -> Option<Vec<EpicGame>> {
        let older = self.folders.older.as_deref()?;
        let files = names_in(older).ok()?;
        let mut games = Vec::new();
        for file in files.iter().filter(|file| file.to_lowercase().ends_with(".item")) {
            match read_text(&older.join(file)).and_then(|text| read_manifest(&serde_json::from_str(&text)?)) {
                Ok(game) => games.extend(game),
                Err(_) => problems.push(format!("Skipped Epic’s {file}, because it’s damaged or in use. Try scanning again.")),
            }
        }
        Some(games)
    }
}

/// Each installation by its id, and whether any line was damaged. The list is added to as things change, so the last line about a
/// game is the true one.
fn latest_installations(lines: &str) -> (IndexMap<String, Value>, bool) {
    let mut latest = IndexMap::new();
    let mut damaged = false;
    for line in lines.lines().filter(|line| !line.trim().is_empty()) {
        match serde_json::from_str::<Value>(line) {
            Ok(entry) => {
                if let Some(id) = text(&entry, "/installationId") {
                    latest.insert(id, entry);
                }
            }
            Err(_) => damaged = true,
        }
    }
    (latest, damaged)
}

/// What Epic's launcher has saved about each game, or nothing if it can't be read.
fn catalogue(current: &Path) -> Value {
    read_text(&current.join("cache").join("prod").join("catalog-cache.json")).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or(Value::Null)
}

/// Wide if Epic has saved one, because that is the shape Aether shows. Epic may only have the tall one.
fn cover(about: &Value, pictures: &HashMap<String, PathBuf>) -> Option<PathBuf> {
    let saved = |image: &Value| {
        let by_address = text(image, "/url").and_then(|address| pictures.get(&sha1_hex(&address)));
        by_address.or_else(|| pictures.get(&text(image, "/md5")?.to_lowercase())).cloned()
    };
    let images = list(about, "/keyImages");
    ["DieselGameBox", "DieselGameBoxTall"].iter().find_map(|kind| images.iter().filter(|image| at(image, "/type") == kind).find_map(saved))
}

/// Every picture Epic has saved, by name. In `images` that is an MD5 from its catalogue. In `heroes`, which has the wide
/// ones, it is the SHA-1 of the picture's address.
fn pictures(images: &Path) -> HashMap<String, PathBuf> {
    let mut found = HashMap::new();
    for (folder, length) in [(images.to_owned(), 32), (images.join("heroes"), 40)] {
        for file in names_in(&folder).unwrap_or_default() {
            let Some(name) = Path::new(&file).file_stem().and_then(|name| name.to_str()).map(str::to_lowercase) else { continue };
            if name.len() == length && name.bytes().all(|c| c.is_ascii_hexdigit()) {
                found.insert(name, folder.join(file));
            }
        }
    }
    found
}

/// The game's folder, if its program is really there.
fn installed_in(entry: &Value, folder: &str) -> Option<PathBuf> {
    let folder = is_on_this_pc(folder).then(|| PathBuf::from(folder))?;
    let program = text(entry, "/launchExecutable").or_else(|| text(entry, "/LaunchExecutable"))?;
    inside(&folder, &program)?.is_file().then_some(folder)
}

/// A game with what Epic's catalogue says about it.
fn described(app: &str, name: String, about: &Value, pictures: &HashMap<String, PathBuf>) -> FoundGame {
    let categories: Vec<String> = list(about, "/categories").iter().filter_map(|category| text(category, "/path")).collect();
    FoundGame {
        cover_file: cover(about, pictures),
        makers: Makers { developers: text(about, "/developer").into_iter().collect(), publishers: Vec::new() },
        ..FoundGame::new(app, name, kind_from(&categories))
    }
}

/// None for add-ons, and for anything whose program isn't on this PC.
fn read_installation(entry: &Value, catalogue: &Value, pictures: &HashMap<String, PathBuf>) -> Option<EpicGame> {
    let (app, namespace, item) = (text(entry, "/artifactId")?, text(entry, "/namespace")?, text(entry, "/itemId")?);
    if ![&app, &namespace, &item].into_iter().all(|id| is_id(id)) || text(entry, "/parentInstallationId").is_some() {
        return None;
    }
    // Epic keeps a line for games since removed. One being updated is marked as incomplete, so only its program tells them apart.
    let folder = installed_in(entry, &text(entry, "/dir")?)?;

    let about = at(catalogue, &format!("/items/{item}/item"));
    if !at(about, "/mainGameItem").is_null() {
        return None;
    }
    let name = text(about, "/title").or_else(|| Some(folder.file_name()?.to_string_lossy().into_owned()))?;
    let game = FoundGame { folder: Some(folder), ..described(&app, name, about, pictures) };
    Some(EpicGame { app, namespace, item, game })
}

/// None for add-ons, and for anything Epic says the owner doesn't have.
fn read_owned(entry: &Value, catalogue: &Value, pictures: &HashMap<String, PathBuf>) -> Result<Option<EpicGame>> {
    let part = |path: &str| text(entry, path).filter(|id| is_id(id)).ok_or(Error::Other("Something is missing."));
    if !at(entry, "/owned").as_bool().ok_or(Error::Other("It doesn’t say who has it."))? {
        return Ok(None);
    }
    let (app, namespace, item) = (part("/appId/appName")?, part("/appId/namespaceId")?, part("/appId/itemId")?);
    let about = at(catalogue, &format!("/items/{item}/item"));
    if !at(about, "/mainGameItem").is_null() {
        return Ok(None);
    }
    let name = text(entry, "/title").or_else(|| text(about, "/title")).ok_or(Error::Other("It has no name."))?;
    let game = described(&app, name, about, pictures);
    Ok(Some(EpicGame { app, namespace, item, game }))
}

fn read_manifest(entry: &Value) -> Result<Option<EpicGame>> {
    let part = |path: &str| text(entry, path).ok_or(Error::Other("Something is missing."));
    let (app, namespace, item) = (part("/AppName")?, part("/CatalogNamespace")?, part("/CatalogItemId")?);
    let (name, folder) = (part("/DisplayName")?, part("/InstallLocation")?);
    if ![&app, &namespace, &item].into_iter().all(|id| is_id(id)) {
        return Err(Error::Other("A name isn’t safe to use."));
    }
    // Add-ons name the game they belong to.
    let extra = text(entry, "/MainGameAppName").is_some_and(|main| main != app);
    if extra || at(entry, "/bIsIncompleteInstall") == &Value::Bool(true) {
        return Ok(None);
    }
    let Some(folder) = installed_in(entry, &folder) else { return Ok(None) };
    let categories: Vec<String> = list(entry, "/AppCategories").iter().filter_map(|category| category.as_str().map(str::to_owned)).collect();
    let mut game = FoundGame::new(&app, name, kind_from(&categories));
    game.folder = Some(folder);
    game.size_bytes = whole(at(entry, "/InstallSize")).filter(|size| *size > 0);
    Ok(Some(EpicGame { app, namespace, item, game }))
}

impl StoreAdapter for EpicAdapter {
    fn id(&self) -> StoreId {
        StoreId::Epic
    }

    fn scan(&self) -> Result<StoreScan> {
        let mut problems = Vec::new();
        let older = self.read_older(&mut problems);
        let current = self.read_current(&mut problems);
        let found = older.is_some() || current.is_some();
        *lock(&self.removable) = current.iter().flatten().map(|game| game.app.clone()).collect();
        // The newer launcher takes over from the older one, so its record wins.
        let games: IndexMap<String, EpicGame> = older.into_iter().chain(current).flatten().map(|game| (game.app.clone(), game)).collect();
        let (mut owned, whole) = self.read_library(&mut problems);
        let found = found || whole || !owned.is_empty();
        owned.retain(|game| !games.contains_key(&game.app));
        *lock(&self.addresses) = games
            .values()
            .chain(&owned)
            .map(|EpicGame { app, namespace, item, .. }| (app.clone(), format!("com.epicgames.launcher://apps/{namespace}%3A{item}%3A{app}")))
            .collect();
        let owned = owned.into_iter().map(|found| found.game).collect();
        Ok(StoreScan { found, games: games.into_values().map(|found| found.game).collect(), owned, whole, problems })
    }

    fn launch_address(&self, store_id: &str) -> Option<Result<String>> {
        Some(self.address(store_id).map(|address| format!("{address}?action=launch&silent=true")))
    }

    /// Epic hasn't documented this, but other launchers use it in the same way.
    fn install_address(&self, store_id: &str) -> Option<Result<String>> {
        Some(self.address(store_id).map(|address| format!("{address}?action=install")))
    }

    /// The same address that the launcher gives Windows, for its own list of installed apps.
    fn uninstaller(&self, store_id: &str) -> Option<Uninstaller> {
        let address = self.address(store_id).ok().filter(|_| lock(&self.removable).contains(store_id))?;
        Some(Uninstaller::Address(format!("{address}?action=uninstall")))
    }

    /// Only from the newer launcher. The older one keeps no record that says how far it has got.
    fn downloads(&self) -> Vec<FoundDownload> {
        let Some(current) = self.folders.current.as_deref() else { return Vec::new() };
        let mut log = lock(&self.log);
        let found = log.get_or_insert_with(|| EpicLog::new(current.join("logs"))).downloads(time::now());
        if found.is_empty() {
            return Vec::new();
        }
        let (catalogue, pictures) = (catalogue(current), pictures(&current.join("images")));
        found
            .into_iter()
            .map(|download| {
                let about = at(&catalogue, &format!("/items/{}/item", download.item));
                FoundDownload {
                    name: text(about, "/title").unwrap_or_else(|| "A game from Epic".into()),
                    cover_file: cover(about, &pictures),
                    store_id: download.app,
                    status: download.status,
                    update: download.update,
                    total_bytes: download.total_bytes,
                    done_bytes: download.done_bytes,
                    // Epic never writes down how far a download has got.
                    estimated: download.done_bytes.is_some(),
                    speed: download.speed,
                }
            })
            .collect()
    }

    fn finished_downloads(&self, since: i64) -> Vec<FoundFinished> {
        let Some(current) = self.folders.current.as_deref() else { return Vec::new() };
        let found = lock(&self.log).get_or_insert_with(|| EpicLog::new(current.join("logs"))).finished(since, time::now());
        if found.is_empty() {
            return Vec::new();
        }
        let (catalogue, pictures) = (catalogue(current), pictures(&current.join("images")));
        found
            .into_iter()
            .map(|one| {
                let about = at(&catalogue, &format!("/items/{}/item", one.item));
                FoundFinished { name: text(about, "/title").unwrap_or_else(|| "A game from Epic".into()), cover_file: cover(about, &pictures), store_id: one.app, update: one.update, total_bytes: one.bytes, at: one.at }
            })
            .collect()
    }

    /// Only from the newer launcher, like its downloads.
    fn waiting_updates(&self) -> Vec<String> {
        let Some(current) = self.folders.current.as_deref() else { return Vec::new() };
        let mut log = lock(&self.log);
        let offered = log.get_or_insert_with(|| EpicLog::new(current.join("logs"))).offered(time::now());
        if offered.is_empty() {
            return Vec::new();
        }
        let installed = read_text(&current.join("installations.jsonl")).map(|lines| latest_installations(&lines).0).unwrap_or_default();
        let versions: HashMap<String, Option<String>> = installed.values().filter_map(|entry| Some((text(entry, "/artifactId")?, text(entry, "/version")))).collect();
        // Its record of what is installed is newer than the log's last look if the update has gone in since.
        let is_waiting = |(app, to): &(&String, &Option<String>)| versions.get(*app).is_some_and(|has| to.is_none() || has != *to);
        offered.iter().filter(is_waiting).map(|(app, _)| app.clone()).collect()
    }

    /// There is no known address for its downloads page, so this only opens the launcher.
    fn downloads_address(&self) -> Option<&'static str> {
        Some("com.epicgames.launcher://")
    }
}
