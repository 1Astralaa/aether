use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use indexmap::IndexMap;

use crate::added::{Added, Arrival};
use crate::joins::{Joined, Joins};
use crate::makers::Makers;
use crate::programs::Running;
use crate::database::Database;
use crate::same_name::same_name;
use crate::missed::StoreTotal;
use crate::sessions::{OpenGame, Saved, Sessions, Timed};
use crate::shared::{Achievement, ActionResult, GameDetails, GameKind, JustPlayed, LibraryChange, LibraryGame, LibraryScan, PickedFile, PlayedBy, Progress, RunningGame, StoreId, WaitingUpdate};
use crate::shop::{OpenAddress, tags};
use crate::stores::files::folder_key;
use crate::stores::{FoundGame, OwnedGame, Program, StoreAdapter, StoreScan, Times, Uninstaller};
use crate::turns::{Shared, each, lock};
use crate::time::MINUTE;
use crate::{Error, Result, time};

/// The kind of address pictures have. It never leaves the window: Aether answers it from pictures already on this PC.
pub const ART_SCHEME: &str = "aether-art";
/// The start of every picture's address. Windows' web engine writes a made-up kind of address differently.
pub const ART: &str = if cfg!(windows) { "http://aether-art.localhost/" } else { "aether-art://localhost/" };

/// The parts of a picture's address, or None if it isn't one.
pub fn art_parts(address: &str) -> Option<Vec<&str>> {
    let parts: Vec<&str> = address.strip_prefix(ART)?.split('/').collect();
    parts.iter().all(|part| !matches!(*part, "" | "." | "..")).then_some(parts)
}

/// What the owner's connected stores add to what is on this PC.
pub trait OwnedGames: Send + Sync {
    /// One for each connected account.
    fn owned(&self, store: StoreId) -> Vec<OwnedBy>;
    fn is_hidden(&self, store: StoreId) -> bool;
}

/// The games one connected account has.
#[derive(Debug, Clone, PartialEq)]
pub struct OwnedBy {
    pub account_id: String,
    pub games: Vec<OwnedGame>,
}

pub type Adapters = Arc<Vec<Arc<dyn StoreAdapter>>>;
type StartProgram = Box<dyn Fn(&Program) -> Result<()> + Send + Sync>;

/// One store's copy of a game.
#[derive(Clone)]
struct Entry {
    adapter: Arc<dyn StoreAdapter>,
    game: FoundGame,
    installed: bool,
    /// The connected accounts that have it.
    owners: Vec<String>,
    /// Each of their times, if there is more than one.
    played_by: Vec<PlayedBy>,
    /// Each account's minutes, whether or not it is connected.
    totals: BTreeMap<String, u64>,
}

impl Entry {
    fn id(&self) -> String {
        format!("{}:{}", self.adapter.id().id(), self.game.store_id)
    }

    fn store(&self) -> StoreId {
        self.adapter.id()
    }

    /// How Aether knows about it, for noticing when it's new.
    fn arrival(&self) -> Arrival {
        Arrival { copy: self.id(), store: self.store(), owners: self.owners.clone(), installed: self.installed, last_played: self.game.last_played.as_deref().and_then(time::parse) }
    }

    /// What Aether timed, or None if the store has its own total. A store's total already has that time in it.
    fn timed(&self, timed: &HashMap<String, Timed>) -> Option<Timed> {
        timed.get(&self.id()).copied().filter(|_| self.game.minutes_played.is_none())
    }

    /// Whose achievements to show: whoever is using the store if they have the game, or the first who does.
    fn player(&self) -> Option<String> {
        let using = self.adapter.account().and_then(|source| source.find_account_id().ok());
        using.filter(|id| self.owners.contains(id)).or_else(|| self.owners.first().cloned())
    }

    /// What anyone on this PC unlocked in it between these times, newest first. None if the game has no achievements.
    fn unlocked_between(&self, from: i64, to: i64) -> std::result::Result<Option<Vec<Achievement>>, String> {
        let (store, store_id) = (self.store(), &self.game.store_id);
        let unreadable = || format!("{}’s record of your achievements couldn’t be read. Open the game’s page to see them.", store.name());
        if store == StoreId::Own {
            return Ok(None);
        }
        let details = self.adapter.details(store_id, self.player().as_deref()).ok_or_else(|| format!("Aether can’t read achievements from {}.", store.name()))?;
        let details = details.map_err(|_| unreadable())?;
        let Some(all) = details.achievements.filter(|all| !all.is_empty()) else {
            return if details.problem.is_some() { Err(unreadable()) } else { Ok(None) };
        };
        // Stores note whole seconds, and can write one down just after the game's window has gone.
        let meanwhile = |at: &str| time::parse(at).is_some_and(|at| (from - 1000..=to + MINUTE).contains(&at));
        let mut found: Vec<Achievement> = Vec::new();
        // Every account's, because the one that played may not be connected.
        for record in self.adapter.achievement_records().iter().filter(|record| record.store_id == *store_id && record.changed >= from) {
            for one in self.adapter.unlocked(record).map_err(|_| unreadable())? {
                if one.unlocked_at.as_deref().is_some_and(meanwhile) && found.iter().all(|other| other.id != one.id) {
                    let rarity = all.iter().find(|other| other.id == one.id).and_then(|other| other.rarity);
                    found.push(Achievement { rarity, picture: one.picture.map(|name| achievement_picture(store, store_id, &name)), ..one });
                }
            }
        }
        found.sort_by(|a, b| b.unlocked_at.cmp(&a.unlocked_at));
        Ok(Some(found))
    }
}

#[derive(Default)]
struct Found {
    /// Each game's copies, by the id of the first.
    games: IndexMap<String, Vec<Entry>>,
    latest: Option<LibraryScan>,
    /// The games as they are without the owner's joining, so that each keeps its own name. Empty if none are joined.
    apart: Vec<LibraryGame>,
}

/// Everything found on this PC, from every store, and everything connected stores say the owner has.
pub struct Library {
    adapters: Adapters,
    accounts: Arc<dyn OwnedGames>,
    open: OpenAddress,
    start: StartProgram,
    found: Mutex<Found>,
    scanning: Shared<LibraryScan>,
    sessions: Sessions,
    joins: Joins,
    added: Added,
}

impl Library {
    pub fn new(adapters: Adapters, accounts: Arc<dyn OwnedGames>, open: OpenAddress, start: StartProgram) -> Self {
        let sessions = Sessions::new(Database::unavailable(), time::real_clock());
        Self { adapters, accounts, open, start, found: Mutex::default(), scanning: Shared::default(), sessions, joins: Joins::new(Database::unavailable()), added: Added::new(Database::unavailable(), time::real_clock()) }
    }

    /// Without this, nothing is timed.
    pub fn timed_by(self, sessions: Sessions) -> Self {
        Self { sessions, ..self }
    }

    /// Without this, no cards can be joined.
    pub fn joined_by(self, joins: Joins) -> Self {
        Self { joins, ..self }
    }

    /// Without this, no game counts as new.
    pub fn noticed_by(self, added: Added) -> Self {
        Self { added, ..self }
    }

    /// The last scan, or a new one if there hasn't been one yet.
    pub fn get(&self) -> LibraryScan {
        let latest = lock(&self.found).latest.clone();
        latest.unwrap_or_else(|| self.scan())
    }

    /// Two scans at once would only do the same work twice, so the second waits for the first.
    pub fn scan(&self) -> LibraryScan {
        self.scanning.run(|| self.scan_all())
    }

    /// A scan that starts from now, for when something has just changed.
    pub fn scan_again(&self) -> LibraryScan {
        self.scanning.settle();
        self.scan()
    }

    fn scan_all(&self) -> LibraryScan {
        let scans = each(&self.adapters, self.adapters.len(), |adapter| {
            let mut scan = adapter.scan().unwrap_or_else(|_| StoreScan {
                found: true,
                problems: vec![format!("{} couldn’t be checked. Try scanning again.", adapter.id().name())],
                ..StoreScan::default()
            });
            let entries = self.with_owned(adapter, std::mem::take(&mut scan.games), &scan.owned);
            (adapter.id(), scan, entries)
        });
        // Checked last, so a store disconnected during the scan is left out.
        let hidden: Vec<StoreId> = self.adapters.iter().map(|adapter| adapter.id()).filter(|id| self.accounts.is_hidden(*id)).collect();
        let mut entries = Vec::new();
        // The stores that were read without trouble, so a game missing from them really isn't there.
        let mut steady = Vec::new();
        let mut latest = LibraryScan {
            games: Vec::new(),
            stores_checked: self.adapters.iter().map(|adapter| adapter.id()).filter(|id| *id != StoreId::Own).collect(),
            stores_found: Vec::new(),
            problems: Vec::new(),
            stores_hidden: hidden.clone(),
            stores_whole: Vec::new(),
            scanned_at: time::iso(time::now()).unwrap_or_default(),
        };
        for (store, scan, found) in scans {
            if scan.found {
                latest.stores_found.push(store);
            }
            if !hidden.contains(&store) {
                if scan.problems.is_empty() {
                    steady.push(store);
                }
                latest.problems.extend(scan.problems);
                if scan.whole {
                    latest.stores_whole.push(store);
                }
                entries.extend(found);
            }
        }
        let alone = together(entries);
        let joined = self.joins.get();
        let apart: Vec<LibraryGame> = if joined.is_empty() { Vec::new() } else { alone.iter().map(|copies| describe(&copies[0].id(), copies, &HashMap::new(), &HashMap::new())).collect() };
        let games: IndexMap<String, Vec<Entry>> = self.join_cards(alone, &joined).into_iter().map(|copies| (copies[0].id(), copies)).collect();
        let is_game = |copy: &&Entry| copy.game.kind == GameKind::Game && !copy.totals.is_empty();
        let total = |copy: &Entry| StoreTotal { copy: copy.id(), name: copy.game.name.clone(), minutes: copy.totals.clone(), last_played: copy.game.last_played.as_deref().and_then(time::parse) };
        self.sessions.compare(&games.values().flatten().filter(is_game).map(total).collect::<Vec<_>>());
        let added = self.added.look(&games.values().flatten().map(Entry::arrival).collect::<Vec<_>>(), &steady);
        let (sessions, timed) = (self.sessions.newest(), self.sessions.timed(self.sessions.two_weeks_ago()));
        // Every copy of a joined game has the same number, but one can be alone if the others are out of view.
        let is_joined = |copies: &[Entry]| copies.len() > 1 && copies.iter().any(|copy| joined.contains_key(&copy.id()));
        latest.games = games.iter().map(|(id, copies)| LibraryGame { joined: is_joined(copies), added: all_new(copies, &added), ..describe(id, copies, &sessions, &timed) }).collect();
        *lock(&self.found) = Found { games, latest: Some(latest.clone()), apart };
        latest
    }

    /// Puts the cards that the owner has joined together. The store that comes first gives the name and the id, as it does for
    /// copies that were put together by name. Two copies from one store always stay apart.
    fn join_cards(&self, games: Vec<Vec<Entry>>, joined: &Joined) -> Vec<Vec<Entry>> {
        let mut all: Vec<Vec<Entry>> = Vec::new();
        let mut places: HashMap<i64, usize> = HashMap::new();
        for copies in games {
            let Some(number) = copies.iter().find_map(|copy| joined.get(&copy.id())) else {
                all.push(copies);
                continue;
            };
            match places.get(number) {
                Some(&place) if !share_a_store(&all[place], &copies) => {
                    all[place].extend(copies);
                    all[place].sort_by_key(|copy| self.adapters.iter().position(|adapter| adapter.id() == copy.store()));
                }
                _ => {
                    places.entry(*number).or_insert(all.len());
                    all.push(copies);
                }
            }
        }
        all
    }

    /// Shows two cards as one game from now on. Nothing in the stores changes.
    pub fn join(&self, id: &str, other: &str) -> LibraryChange {
        let (Some(one), Some(two)) = (self.copies(id), self.copies(other)) else { return self.not_changed("Aether can’t find that game any more. Scan again in Settings.") };
        if id == other || share_a_store(&one, &two) || one[0].game.kind != two[0].game.kind {
            return self.not_changed("Only cards from different stores can be joined, and a game can’t be joined to an app.");
        }
        let copies: Vec<String> = one.iter().chain(&two).map(Entry::id).collect();
        self.after_joining(self.joins.join(&copies).map(|()| true), &copies[0])
    }

    /// Goes back to one card for each name.
    pub fn separate(&self, id: &str) -> LibraryChange {
        let copies = self.copy_ids(id);
        let Some(first) = copies.first() else { return self.not_changed("Aether can’t find that game any more. Scan again in Settings.") };
        self.after_joining(self.joins.separate(&copies).map(|()| true), first)
    }

    /// Undoes the last join or separation. `copy` is a game to give the new id of.
    pub fn undo_joining(&self, copy: &str) -> LibraryChange {
        self.after_joining(self.joins.undo(), copy)
    }

    fn after_joining(&self, changed: Result<bool>, copy: &str) -> LibraryChange {
        match changed {
            Ok(true) => {
                let library = self.scan_again();
                LibraryChange { ok: true, message: String::new(), library, game: self.game_of(copy).map(|game| game.id) }
            }
            Ok(false) => self.not_changed("There’s nothing to undo any more."),
            Err(_) => self.not_changed("Aether couldn’t save that. Close Aether, open it again, then try once more."),
        }
    }

    fn not_changed(&self, message: &str) -> LibraryChange {
        LibraryChange { ok: false, message: message.into(), library: self.get(), game: None }
    }

    /// Every game under each name its stores give it, so that the Store knows a joined one by all of them. Files the owner added
    /// are left out, because having one doesn't mean that they own the game at a store.
    pub fn by_every_name(&self) -> Vec<LibraryGame> {
        let games = self.get().games;
        let apart = lock(&self.found).apart.clone();
        let mut all = if apart.is_empty() { games } else { apart };
        all.retain(|game| game.stores != [StoreId::Own]);
        all
    }

    /// The number of the file the owner added for this game.
    pub fn own_file(&self, id: &str) -> Option<i64> {
        self.copies(id)?.iter().find(|copy| copy.store() == StoreId::Own)?.game.store_id.parse().ok()
    }

    /// What to say after adding, changing or removing the file with this number.
    pub fn after_own(&self, changed: std::result::Result<i64, String>) -> LibraryChange {
        match changed {
            Ok(id) => {
                let library = self.scan_again();
                LibraryChange { ok: true, message: String::new(), library, game: self.game_of(&format!("{}:{id}", StoreId::Own.id())).map(|game| game.id) }
            }
            Err(message) => self.not_changed(&message),
        }
    }

    /// Adds what the library knows about a file the owner has just picked.
    pub fn look_up(&self, picked: PickedFile) -> PickedFile {
        self.get();
        let (already, inside) = match self.copy_with(Path::new(&picked.file)) {
            Some((id, copy)) if copy.game.own.as_ref().is_some_and(|own| folder_key(&own.file) == folder_key(&picked.file)) => (Some(id), None),
            Some((_, copy)) if copy.adapter.id() != StoreId::Own => (None, Some(copy.game.name)),
            _ => (None, None),
        };
        PickedFile { already, inside, ..picked }
    }

    /// Installed games, then any others the owner has. The same game is never listed twice, however many accounts have it.
    /// `listed` are the ones that the store's own list on this PC adds.
    fn with_owned(&self, adapter: &Arc<dyn StoreAdapter>, games: Vec<FoundGame>, listed: &[FoundGame]) -> Vec<Entry> {
        let people: Vec<(OwnedBy, HashMap<String, Times>)> = self
            .accounts
            .owned(adapter.id())
            .into_iter()
            .map(|person| {
                let here = adapter.account().map(|source| source.times(&person.account_id)).unwrap_or_default();
                (person, here)
            })
            .collect();
        let mut owned: IndexMap<String, OwnedGame> = IndexMap::new();
        let mut owners: HashMap<String, Vec<String>> = HashMap::new();
        let mut times: HashMap<String, Vec<(String, Times)>> = HashMap::new();
        for (person, here) in people {
            let mut played = here;
            for game in person.games {
                let known = played.entry(game.store_id.clone()).or_default();
                *known = newer(std::mem::take(known), Times { minutes: game.minutes_played, minutes_two_weeks: game.minutes_two_weeks, last_played: game.last_played.clone() });
                owners.entry(game.store_id.clone()).or_default().push(person.account_id.clone());
                owned.entry(game.store_id.clone()).or_insert(game);
            }
            for (store_id, played) in played {
                times.entry(store_id).or_default().push((person.account_id.clone(), played));
            }
        }

        // Kept apart from the same account once it is connected, because the store can then know of more.
        let using = adapter.account().and_then(|source| source.find_account_id().ok()).map(|id| format!("pc {id}"));
        let entry = |game: FoundGame, installed, here: Option<u64>| {
            let mut totals: BTreeMap<String, u64> = times.get(&game.store_id).into_iter().flatten().filter_map(|(id, played)| Some((id.clone(), played.minutes?))).collect();
            if totals.is_empty() {
                totals.extend(using.clone().zip(here));
            }
            let owners = owners.get(&game.store_id).cloned().unwrap_or_default();
            let theirs = times.get(&game.store_id).into_iter().flatten().filter(|(id, _)| owners.len() > 1 && owners.contains(id));
            let played_by = theirs
                .map(|(id, played)| PlayedBy {
                    id: id.clone(),
                    minutes_played: played.minutes,
                    minutes_two_weeks: played.minutes_two_weeks,
                    last_played: played.last_played.clone(),
                })
                .collect();
            Entry { adapter: Arc::clone(adapter), owners, played_by, totals, game, installed }
        };
        let mut entries = Vec::new();
        for mut game in games {
            owned.shift_remove(&game.store_id);
            let here = game.minutes_played;
            if let Some(played) = times.get(&game.store_id).map(|times| all_times(times)) {
                if played.minutes.is_some() {
                    (game.minutes_played, game.minutes_two_weeks) = (played.minutes, played.minutes_two_weeks);
                }
                game.last_played = game.last_played.max(played.last_played);
            }
            entries.push(entry(game, true, here));
        }
        let owned: Vec<OwnedGame> = owned
            .into_values()
            .map(|game| {
                let played = times.get(&game.store_id).map(|times| all_times(times)).unwrap_or_default();
                OwnedGame { minutes_played: played.minutes, minutes_two_weeks: played.minutes_two_weeks, last_played: played.last_played, ..game }
            })
            .collect();
        entries.extend(adapter.describe_owned(&owned).into_iter().map(|game| entry(game, false, None)));
        for game in listed {
            if entries.iter().all(|known| known.game.store_id != game.store_id) {
                entries.push(entry(game.clone(), false, None));
            }
        }
        entries
    }

    fn copies(&self, id: &str) -> Option<Vec<Entry>> {
        lock(&self.found).games.get(id).cloned()
    }

    /// The id of each store's copy of a game, or none if a scan hasn't found it.
    pub fn copy_ids(&self, id: &str) -> Vec<String> {
        lock(&self.found).games.get(id).into_iter().flatten().map(Entry::id).collect()
    }

    /// How long Aether has timed the copies whose store gives no total, up to now.
    pub fn minutes_timed(&self, id: &str) -> u64 {
        let timed = self.sessions.timed(self.sessions.two_weeks_ago());
        self.copies(id).iter().flatten().filter_map(|copy| copy.timed(&timed)).map(|one| whole_minutes(one.seconds)).sum()
    }

    /// The game each copy belongs to, from the last scan.
    pub fn ids_by_copy(&self) -> HashMap<String, String> {
        lock(&self.found).games.iter().flat_map(|(id, copies)| copies.iter().map(|copy| (copy.id(), id.clone()))).collect()
    }

    /// The installed games from the last scan that have an update waiting. Never connects.
    pub fn waiting_updates(&self) -> Vec<WaitingUpdate> {
        let installed: HashMap<String, String> = {
            let found = lock(&self.found);
            found.games.iter().flat_map(|(id, copies)| copies.iter().filter(|copy| copy.installed).map(|copy| (copy.id(), id.clone()))).collect()
        };
        let waiting = each(&self.adapters, self.adapters.len(), |adapter| (adapter.id(), adapter.waiting_updates()));
        let all = waiting.into_iter().flat_map(|(store, ids)| ids.into_iter().map(move |id| (store, id)));
        all.filter_map(|(store, store_id)| Some(WaitingUpdate { id: installed.get(&format!("{}:{store_id}", store.id()))?.clone(), store })).collect()
    }

    /// The name of a game a scan has found.
    pub fn name(&self, id: &str) -> Option<String> {
        Some(self.copies(id)?.first()?.game.name.clone())
    }

    /// Every game's name and what is saved on this PC about who made it, by its id. Never connects.
    pub fn names_and_makers(&self) -> HashMap<String, (String, Makers)> {
        let games: Vec<(String, Vec<Entry>)> = lock(&self.found).games.iter().map(|(id, copies)| (id.clone(), copies.clone())).collect();
        let saved: HashMap<StoreId, HashMap<String, Makers>> = self
            .adapters
            .iter()
            .map(|adapter| {
                let ids: Vec<&str> = games.iter().flat_map(|(_, copies)| copies).filter(|copy| copy.store() == adapter.id()).map(|copy| copy.game.store_id.as_str()).collect();
                (adapter.id(), adapter.makers(&ids))
            })
            .collect();
        games
            .into_iter()
            .map(|(id, copies)| {
                let known = copies.iter().fold(Makers::default(), |known, copy| known.or(saved.get(&copy.store()).and_then(|all| all.get(&copy.game.store_id)).cloned().unwrap_or_default()).or(copy.game.makers.clone()));
                (id, (copies[0].game.name.clone(), known))
            })
            .collect()
    }

    /// Every game's name and the tags its stores have saved on this PC, by its id. Never connects.
    pub fn names_and_tags(&self) -> HashMap<String, (String, Vec<&'static str>)> {
        let games: Vec<(String, Vec<Entry>)> = lock(&self.found).games.iter().map(|(id, copies)| (id.clone(), copies.clone())).collect();
        let saved: HashMap<StoreId, HashMap<String, Vec<&'static str>>> = self
            .adapters
            .iter()
            .map(|adapter| {
                let ids: Vec<&str> = games.iter().flat_map(|(_, copies)| copies).filter(|copy| copy.store() == adapter.id()).map(|copy| copy.game.store_id.as_str()).collect();
                (adapter.id(), adapter.tags(&ids))
            })
            .collect();
        games
            .into_iter()
            .map(|(id, copies)| {
                let tags = tags::joined(copies.iter().filter_map(|copy| Some(&saved.get(&copy.store())?.get(&copy.game.store_id)?[..])));
                (id, (copies[0].game.name.clone(), tags))
            })
            .collect()
    }

    /// The name of a game by its store's id for it. Scans again if it isn't known, because it may be newly installed.
    pub fn name_at(&self, store: StoreId, store_id: &str) -> Option<String> {
        let known = || {
            let found = lock(&self.found);
            found.games.values().flatten().find(|copy| copy.store() == store && copy.game.store_id == store_id).map(|copy| copy.game.name.clone())
        };
        known().or_else(|| {
            self.scan();
            known()
        })
    }

    /// The installed game this program belongs to, from the last scan. It never waits for a new one.
    pub fn game_with(&self, program: &Path) -> Option<LibraryGame> {
        let (id, _) = self.copy_with(program)?;
        lock(&self.found).latest.as_ref()?.games.iter().find(|game| game.id == id).cloned()
    }

    /// The game with this copy, from the last scan. Another store's copy may have been the first when the id was saved.
    pub fn game_of(&self, copy: &str) -> Option<LibraryGame> {
        let found = lock(&self.found);
        let (id, _) = found.games.iter().find(|(id, copies)| *id == copy || copies.iter().any(|one| one.id() == copy))?;
        found.latest.as_ref()?.games.iter().find(|game| game.id == *id).cloned()
    }

    /// The same as `game_with`, but gives the game's id and the store's copy.
    fn copy_with(&self, program: &Path) -> Option<(String, Entry)> {
        let program = PathBuf::from(folder_key(program.to_str()?));
        let found = lock(&self.found);
        let depth = |copy: &Entry| {
            // The very file the owner added is certain, wherever it is.
            if copy.game.own.as_ref().is_some_and(|own| Path::new(&folder_key(&own.file)) == program) {
                return Some((usize::MAX, false));
            }
            let folder = PathBuf::from(folder_key(copy.game.folder.as_ref()?.to_str()?));
            (copy.installed && program.starts_with(&folder)).then(|| (folder.components().count(), copy.store() != StoreId::Own))
        };
        // One game's folder can be inside another's, so the closest wins. In the same folder, such as for a mod, it's the store's game.
        let (_, id, copy) = found.games.iter().flat_map(|(id, copies)| copies.iter().filter_map(move |copy| Some((depth(copy)?, id, copy)))).max_by_key(|(depth, ..)| *depth)?;
        Some((id.clone(), copy.clone()))
    }

    /// The installed games these programs belong to, the last one opened first. A game with more than one program counts
    /// from the first.
    pub fn running(&self, programs: &[Running]) -> Vec<RunningGame> {
        self.opened(programs).into_iter().map(|(id, (_, since))| RunningGame { id, since: since.and_then(time::iso) }).collect()
    }

    /// Whether any of these programs is a Riot game. Riot's anti-cheat watches for other programs' windows over its games and
    /// has no list of ones it allows, so Aether's overlay stays closed while one is open. This doesn't ask which card the game
    /// is on, because the owner may have added its .exe themselves.
    pub fn keeps_overlay_away(&self, programs: &[Running]) -> bool {
        let found = lock(&self.found);
        let riot = found.games.values().flatten().filter(|copy| copy.store() == StoreId::Riot && copy.installed);
        let folders: Vec<PathBuf> = riot.filter_map(|copy| Some(PathBuf::from(folder_key(copy.game.folder.as_ref()?.to_str()?)))).collect();
        programs.iter().filter_map(|program| program.file.to_str()).any(|file| folders.iter().any(|folder| Path::new(&folder_key(file)).starts_with(folder)))
    }

    fn opened(&self, programs: &[Running]) -> IndexMap<String, (Entry, Option<i64>)> {
        let mut games: IndexMap<String, (Entry, Option<i64>)> = IndexMap::new();
        for program in programs {
            let Some((id, copy)) = self.copy_with(&program.file) else { continue };
            let (_, since) = games.entry(id).or_insert((copy, None));
            *since = [*since, program.started].into_iter().flatten().min();
        }
        games.sort_by(|_, (_, a), _, (_, b)| b.cmp(a));
        games
    }

    /// The same, and times the games. Apps are left out, because some stay open all day.
    pub fn look_at(&self, programs: &[Running]) -> Vec<RunningGame> {
        let opened = self.opened(programs);
        let games: Vec<OpenGame> = opened
            .iter()
            .filter(|(_, (copy, _))| copy.game.kind == GameKind::Game)
            .map(|(id, (copy, since))| OpenGame { id: id.clone(), copy: copy.id(), name: copy.game.name.clone(), since: *since })
            .collect();
        self.sessions.look(&games);
        opened.into_iter().map(|(id, (_, since))| RunningGame { id, since: since.and_then(time::iso) }).collect()
    }

    /// The game that closed last, with what was unlocked while it was open. None once the owner has seen it, or while any
    /// game is open.
    pub fn just_played(&self) -> Option<JustPlayed> {
        let one = self.sessions.just_ended()?;
        let (game, copy) = lock(&self.found).games.iter().find_map(|(id, copies)| Some((id.clone(), copies.iter().find(|copy| copy.id() == one.copy)?.clone())))?;
        let (achievements, problem) = match copy.unlocked_between(one.started, one.ended) {
            Ok(achievements) => (achievements, String::new()),
            Err(problem) => (None, problem),
        };
        Some(JustPlayed { game, store: copy.store(), started: time::iso(one.started)?, ended: time::iso(one.ended)?, minutes: one.minutes, achievements, problem })
    }

    /// `ended` is the one from `just_played`.
    pub fn just_played_seen(&self, ended: i64) {
        self.sessions.ended_seen(ended);
    }

    /// Only for games a scan has found. The achievements are the ones `account_id` has. If that is None, or an account
    /// without the game, they are from every connected account that has it, together.
    pub fn details(&self, id: &str, account_id: Option<&str>) -> GameDetails {
        let Some(copies) = self.copies(id) else { return GameDetails::default() };
        let details = Self::saved_details(&copies, account_id);
        let said = Makers { developers: details.developers, publishers: details.publishers };
        let Makers { developers, publishers } = copies.iter().fold(said, |known, copy| known.or(copy.game.makers.clone()));
        GameDetails { developers, publishers, ..details }
    }

    fn saved_details(copies: &[Entry], account_id: Option<&str>) -> GameDetails {
        let problem = |problem: String| GameDetails { problem: Some(problem), ..GameDetails::default() };
        let look = |copy: &Entry| {
            let chosen = account_id.filter(|id| copy.owners.iter().any(|owner| owner == id)).map(str::to_owned);
            let together = chosen.is_none() && copy.owners.len() > 1;
            let player = chosen.or_else(|| copy.player());
            let mut details = copy.adapter.details(&copy.game.store_id, player.as_deref())?;
            if together {
                for other in copy.owners.iter().filter(|id| Some(*id) != player.as_ref()) {
                    details = details.and_then(|all| Ok(with_achievements(all, copy.adapter.details(&copy.game.store_id, Some(other)).unwrap_or(Err(Error::Missing))?)));
                }
            }
            Some((copy.clone(), details, player.filter(|_| !together)))
        };
        let Some((copy, details, player)) = copies.iter().find_map(look) else {
            if matches!(copies[0].store(), StoreId::Own | StoreId::Riot) {
                return GameDetails { achievements: Some(Vec::new()), ..GameDetails::default() };
            }
            let store = copies[0].store().name();
            return problem(format!("Aether can’t read achievements from {store}. Open {store} to see them."));
        };
        let store = copy.store();
        let Ok(mut details) = details else {
            return problem(format!("{}’s record of this {} couldn’t be read. Close this page and open it again.", store.name(), copy.game.kind.word()));
        };
        details.achievements_of = player;
        for achievement in details.achievements.iter_mut().flatten() {
            achievement.picture = achievement.picture.take().map(|name| achievement_picture(store, &copy.game.store_id, &name));
        }
        details
    }

    /// Only starts games that a store's own records point to. `from` picks a copy when there is more than one.
    pub fn play(&self, id: &str, from: Option<StoreId>) -> ActionResult {
        let Some(copies) = self.copies(id) else { return ActionResult::failed("Aether can’t find that game any more. Scan again in Settings.") };
        let Some(copy) = copies.iter().find(|copy| copy.installed && from.is_none_or(|from| copy.store() == from)) else {
            let why = from.map_or_else(|| " yet. Install it first".into(), |from| format!(" from {}", from.name()));
            return ActionResult::failed(format!("{} isn’t installed{why}.", copies[0].game.name));
        };
        let (name, store, store_id) = (&copy.game.name, copy.store().name(), &copy.game.store_id);
        if let Some(address) = copy.adapter.launch_address(store_id) {
            return match address.and_then(|address| (self.open)(&address)) {
                Ok(()) => ActionResult::worked(format!("Asked {store} to start {name}.")),
                Err(_) => ActionResult::failed(format!("{name} didn’t start. Check that {store} opens, then try again.")),
            };
        }
        let program = copy.adapter.program(store_id).unwrap_or(Err(Error::Other("No way to start it.")));
        match program.and_then(|program| (self.start)(&program)) {
            Ok(()) if copy.store() == StoreId::Riot => ActionResult::worked(format!("Opening {name} in the Riot Client. Press Play there to start it.")),
            Ok(()) => ActionResult::worked(format!("Starting {name}.")),
            Err(error) if copy.store() == StoreId::Own => ActionResult::failed(match error {
                Error::Missing => format!("Aether can’t find {name}’s file. If you moved it, open its page, press Edit and choose it again."),
                Error::NeedsPermission => format!("Windows needs an administrator’s permission to start {name}, and can’t take launch options with it. Press Edit on its page and clear them, or start it from Windows."),
                _ => format!("{name} didn’t start. If Windows asked for permission, press Play again and choose Yes. Otherwise, try opening the file in Windows."),
            }),
            Err(_) => ActionResult::failed(format!("{name} didn’t start. Try starting it from the Windows Start menu.")),
        }
    }

    /// Hands over to the store's own app, which asks where to install it.
    pub fn install(&self, id: &str) -> ActionResult {
        let Some(copies) = self.copies(id) else { return ActionResult::failed("Aether can’t find that game any more. Scan again in Settings.") };
        let name = &copies[0].game.name;
        if copies.iter().any(|copy| copy.installed) {
            return ActionResult::failed(format!("{name} is already installed."));
        }
        let Some((copy, address)) = copies.iter().find_map(|copy| Some((copy, copy.adapter.install_address(&copy.game.store_id)?))) else {
            let store = copies[0].store().name();
            return ActionResult::failed(format!("Aether can’t ask {store} to install games. Open {store} and install it there."));
        };
        let store = copy.store().name();
        let quietly = copy.adapter.install_program(&copy.game.store_id).is_some_and(|program| (self.start)(&program).is_ok());
        match if quietly { Ok(()) } else { address.and_then(|address| (self.open)(&address)) } {
            Ok(()) => ActionResult::worked(format!("Asked {store} to install {name}. {store} will ask where to put it.")),
            Err(_) => ActionResult::failed(format!("{store} didn’t open. Open it yourself, then install {name} there.")),
        }
    }

    /// Has a store remove its copy of a game. Aether never deletes anything itself.
    pub fn uninstall(&self, id: &str, from: StoreId) -> ActionResult {
        let Some(copies) = self.copies(id) else { return ActionResult::failed("Aether can’t find that game any more. Scan again in Settings.") };
        let Some(copy) = copies.iter().find(|copy| copy.installed && copy.store() == from) else {
            return ActionResult::failed(format!("{} isn’t installed from {}.", copies[0].game.name, from.name()));
        };
        let (name, store) = (&copy.game.name, from.name());
        if self.sessions.is_open(id) {
            return ActionResult::failed(format!("{name} is open. Close it, then uninstall it."));
        }
        let asked = match copy.adapter.uninstaller(&copy.game.store_id) {
            Some(Uninstaller::Address(address)) => (self.open)(&address),
            Some(Uninstaller::Program(program)) => (self.start)(&program),
            None => return ActionResult::failed(format!("Aether can’t ask {store} to uninstall {name}. Open {store} and uninstall it there.")),
        };
        match asked {
            Ok(()) if from == StoreId::Xbox => ActionResult::worked(format!("Opened {name} in Windows Settings. Press Uninstall there.")),
            Ok(()) if from == StoreId::Gog => ActionResult::worked(format!("Opened GOG’s uninstaller for {name}. Carry on there.")),
            Ok(()) => ActionResult::worked(format!("Asked {store} to uninstall {name}. Carry on there.")),
            Err(_) => ActionResult::failed(format!("{name} wasn’t uninstalled, because {store} didn’t open. If Windows asked for permission, try again and choose Yes.")),
        }
    }

    /// The picture file behind an address from a scan or `details`, or None for anything else.
    pub fn art_file(&self, address: &str) -> Option<PathBuf> {
        let parts = art_parts(address)?;
        let (store, store_id) = (StoreId::read(parts.first()?)?, *parts.get(1)?);
        if let ["people", account_id, "picture"] = parts[1..] {
            let people = self.adapters.iter().find(|adapter| adapter.id() == store)?.account()?.people();
            return people.into_iter().find(|person| person.account_id == account_id)?.picture_file;
        }
        let found = lock(&self.found);
        let Entry { adapter, game, .. } = found.games.values().flatten().find(|copy| copy.store() == store && copy.game.store_id == store_id)?;
        match parts[2..] {
            // A file the owner added has a different address for each cover, so that the page doesn't keep showing the one before.
            ["cover"] | ["cover", _] => game.cover_file.clone(),
            ["hero"] => game.hero_file.clone(),
            ["achievement", name] => adapter.achievement_picture(store_id, name),
            _ => None,
        }
    }
}

fn share_a_store(one: &[Entry], two: &[Entry]) -> bool {
    one.iter().any(|copy| two.iter().any(|other| other.store() == copy.store()))
}

/// Puts copies of one game from different stores together, by name. Two games with one name at the same store stay apart.
fn together(entries: Vec<Entry>) -> Vec<Vec<Entry>> {
    let mut games: Vec<Vec<Entry>> = Vec::new();
    let mut by_name: HashMap<(GameKind, String), usize> = HashMap::new();
    for entry in entries {
        // The owner has just given it a name and picture of its own, so it keeps its own card unless they join it.
        if entry.store() == StoreId::Own {
            games.push(vec![entry]);
            continue;
        }
        let key = (entry.game.kind, same_name(&entry.game.name));
        let known = by_name.get(&key).copied();
        match known {
            Some(place) if !games[place].iter().any(|copy| copy.store() == entry.store()) => games[place].push(entry),
            _ => {
                if known.is_none() && !key.1.is_empty() {
                    by_name.insert(key, games.len());
                }
                games.push(vec![entry]);
            }
        }
    }
    games
}

/// The address of an achievement's picture, for `Library::art_file`.
pub fn achievement_picture(store: StoreId, store_id: &str, name: &str) -> String {
    format!("{ART}{}/{store_id}/achievement/{name}", store.id())
}

/// The address of an account's picture, for `Library::art_file`.
pub fn person_picture(store: StoreId, account_id: &str) -> String {
    format!("{ART}{}/people/{account_id}/picture", store.id())
}

/// One account's times, from this PC and from its store. Either can be behind, and the total only ever goes up.
fn newer(here: Times, store: Times) -> Times {
    let last_played = here.last_played.clone().max(store.last_played.clone());
    Times { last_played, ..if here.minutes >= store.minutes { here } else { store } }
}

/// Every account's times for one game together.
fn all_times(times: &[(String, Times)]) -> Times {
    Times {
        minutes: total(times.iter().map(|(_, one)| one.minutes)),
        minutes_two_weeks: total(times.iter().map(|(_, one)| one.minutes_two_weeks)),
        last_played: times.iter().filter_map(|(_, one)| one.last_played.clone()).max(),
    }
}

/// Adds another account's achievements to a game's. If either couldn't be read, says so instead of showing too few.
fn with_achievements(all: GameDetails, other: GameDetails) -> GameDetails {
    if let Some(problem) = all.problem.clone().or(other.problem) {
        return GameDetails { achievements: None, problem: Some(problem), ..all }
    }
    let Some(theirs) = other.achievements else { return all };
    let Some(mut achievements) = all.achievements else { return GameDetails { achievements: Some(theirs), ..all } };
    let mut theirs: HashMap<String, Achievement> = theirs.into_iter().map(|one| (one.id.clone(), one)).collect();
    for mine in &mut achievements {
        let Some(theirs) = theirs.remove(&mine.id) else { continue };
        mine.unlocked_at = [mine.unlocked_at.take(), theirs.unlocked_at].into_iter().flatten().min();
        mine.unlocked |= theirs.unlocked;
        let further = |progress: Option<Progress>| progress.map_or(-1.0, |progress| progress.done);
        mine.progress = if further(theirs.progress) > further(mine.progress) { theirs.progress } else { mine.progress }.filter(|_| !mine.unlocked);
        mine.rarity = mine.rarity.or(theirs.rarity);
    }
    GameDetails { achievements: Some(achievements), ..all }
}

/// Adds up what is known. None if nothing is.
fn total(values: impl Iterator<Item = Option<u64>>) -> Option<u64> {
    values.flatten().reduce(u64::saturating_add)
}

/// When a game joined the library. None if the owner already had any copy of it, because then it isn't new to them.
fn all_new(copies: &[Entry], added: &HashMap<String, i64>) -> Option<String> {
    let times: Option<Vec<i64>> = copies.iter().map(|copy| added.get(&copy.id()).copied()).collect();
    time::iso(times?.into_iter().min()?)
}

fn whole_minutes(seconds: i64) -> u64 {
    u64::try_from(seconds / 60).unwrap_or(0)
}

fn describe(id: &str, copies: &[Entry], sessions: &HashMap<String, Saved>, timed_copies: &HashMap<String, Timed>) -> LibraryGame {
    let installed = || copies.iter().filter(|copy| copy.installed);
    let art = |picture: &str, file: fn(&FoundGame) -> &Option<PathBuf>| {
        copies.iter().find(|copy| file(&copy.game).is_some()).map(|copy| format!("{ART}{}/{}/{picture}", copy.store().id(), copy.game.store_id))
    };
    let last_played = copies.iter().filter_map(|copy| copy.game.last_played.clone()).max();
    // Another store's copy may have been the first when it was timed.
    let timed = copies.iter().filter_map(|copy| sessions.get(&copy.id())).max_by_key(|saved| saved.seen());
    let (last_played, last_session) = timed.map_or((last_played.clone(), None), |saved| saved.with_store(last_played));
    let by_aether: Vec<Timed> = copies.iter().filter_map(|copy| copy.timed(timed_copies)).collect();
    let minutes_timed: u64 = by_aether.iter().map(|one| whole_minutes(one.seconds)).sum();
    let any_timed = minutes_timed > 0;
    LibraryGame {
        id: id.to_owned(),
        name: copies[0].game.name.clone(),
        kind: copies[0].game.kind,
        cover: copies[0].game.own.as_ref().map_or_else(|| art("cover", |game| &game.cover_file), |own| own.cover.clone()),
        hero: art("hero", |game| &game.hero_file),
        stores: copies.iter().map(Entry::store).collect(),
        installed: installed().next().is_some(),
        installed_from: installed().map(Entry::store).collect(),
        owners: copies.iter().flat_map(|copy| copy.owners.clone()).collect(),
        played_by: copies.iter().flat_map(|copy| copy.played_by.clone()).collect(),
        size_bytes: total(installed().map(|copy| copy.game.size_bytes)),
        minutes_played: total(copies.iter().map(|copy| copy.game.minutes_played).chain([any_timed.then_some(minutes_timed)])),
        minutes_timed,
        timed_stores: copies.iter().filter(|copy| copy.game.minutes_played.is_none()).map(Entry::store).collect(),
        // The store's, if any gives it, so that this never mixes the two.
        minutes_two_weeks: total(copies.iter().map(|copy| copy.game.minutes_two_weeks)).or_else(|| any_timed.then(|| by_aether.iter().map(|one| whole_minutes(one.two_weeks)).sum())),
        // Aether misses anything played while it was closed, and stores only give totals.
        minutes_this_week: None,
        last_played,
        last_session,
        joined: false,
        uninstall_from: installed().filter(|copy| copy.adapter.uninstaller(&copy.game.store_id).is_some()).map(Entry::store).collect(),
        added: None,
        own: copies.iter().find_map(|copy| copy.game.own.clone()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shared::Session;
    use crate::stores::AchievementRecord;

    fn one(id: &str, unlocked_at: Option<&str>, done: Option<f64>) -> Achievement {
        let progress = done.map(|done| Progress { done, total: 10.0 });
        let unlocked_at = unlocked_at.map(str::to_owned);
        Achievement { id: id.into(), name: id.into(), description: String::new(), hidden: false, unlocked: unlocked_at.is_some(), unlocked_at, progress, rarity: None, picture: None }
    }

    fn details(achievements: Vec<Achievement>) -> GameDetails {
        GameDetails { achievements: Some(achievements), ..GameDetails::default() }
    }

    struct Store;

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            let makers = Makers { developers: vec!["Another".into()], publishers: vec!["A Seller".into()] };
            let game = |id: &str, folder: &str| FoundGame { folder: Some(folder.into()), makers: makers.clone(), ..FoundGame::new(id, format!("Game {id}"), GameKind::Game) };
            Ok(StoreScan { found: true, games: vec![game("1", "/games/One"), game("2", "/games/One/Two"), FoundGame::new("3", "Game 3", GameKind::Game)], problems: vec![], ..StoreScan::default() })
        }

        fn waiting_updates(&self) -> Vec<String> {
            vec!["2".into(), "gone".into()]
        }

        fn tags(&self, store_ids: &[&str]) -> HashMap<String, Vec<&'static str>> {
            assert_eq!(store_ids, ["1", "2", "3"]);
            HashMap::from([("2".into(), vec!["rpg", "co-op"])])
        }

        fn makers(&self, _: &[&str]) -> HashMap<String, Makers> {
            HashMap::from([("2".into(), Makers { developers: vec!["A Maker".into()], publishers: vec![] })])
        }
    }

    struct Nobody;

    impl OwnedGames for Nobody {
        fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, _: StoreId) -> bool {
            false
        }
    }

    #[test]
    fn knows_which_game_a_program_belongs_to() {
        let library = Library::new(Arc::new(vec![Arc::new(Store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        let name = |program: &str| library.game_with(Path::new(program)).map(|game| game.name);
        assert_eq!(name("/games/One/bin/game.exe"), None, "nothing has been scanned");
        library.scan();
        assert_eq!(name("/games/one/bin/GAME.exe").as_deref(), Some("Game 1"));
        assert_eq!(name("/games/One/Two/game.exe").as_deref(), Some("Game 2"));
        assert_eq!(name("/games/One more/game.exe"), None);
        assert_eq!(name("/windows/explorer.exe"), None);
    }

    #[test]
    fn names_the_games_with_an_update_waiting() {
        let library = Library::new(Arc::new(vec![Arc::new(Store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        assert_eq!(library.waiting_updates(), [], "nothing has been scanned");
        library.scan();
        assert_eq!(library.waiting_updates(), [WaitingUpdate { id: "steam:2".into(), store: StoreId::Steam }]);
    }

    #[test]
    fn gives_every_games_tags_in_the_usual_order() {
        let library = Library::new(Arc::new(vec![Arc::new(Store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        library.scan();
        let found = library.names_and_tags();
        assert_eq!((found.len(), &found["steam:2"], &found["steam:3"]), (3, &("Game 2".to_owned(), vec!["co-op", "rpg"]), &("Game 3".to_owned(), vec![])));
    }

    #[test]
    fn puts_together_what_is_saved_about_who_made_each_game() {
        let library = Library::new(Arc::new(vec![Arc::new(Store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        library.scan();
        let found = library.names_and_makers();
        let (name, makers) = &found["steam:2"];
        assert_eq!((name.as_str(), &makers.developers[0][..], &makers.publishers[0][..]), ("Game 2", "A Maker", "A Seller"));
        assert_eq!((&found["steam:1"].1.developers[0][..], &found["steam:3"].1), ("Another", &Makers::default()));
    }

    #[test]
    fn lists_each_running_game_once_with_the_newest_first() {
        let library = Library::new(Arc::new(vec![Arc::new(Store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        let program = |file: &str, started| Running { file: file.into(), started };
        let open = [program("/games/One/game.exe", Some(2_000)), program("/games/One/launcher.exe", Some(1_000)), program("/windows/explorer.exe", Some(0)), program("/games/One/Two/game.exe", Some(5_000))];
        assert_eq!(library.running(&open), [], "nothing has been scanned");
        library.scan();
        let game = |id: &str, since: Option<i64>| RunningGame { id: format!("steam:{id}"), since: since.and_then(time::iso) };
        assert_eq!(library.running(&open), [game("2", Some(5_000)), game("1", Some(1_000))]);
        assert_eq!(library.running(&[program("/games/One/game.exe", None)]), [game("1", None)]);
        assert_eq!(library.running(&[]), []);
    }

    #[test]
    fn shows_how_long_a_game_was_last_played() {
        let library = Library::new(Arc::new(vec![Arc::new(Store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        let library = library.timed_by(Sessions::new(Database::in_memory().unwrap(), Arc::new(|| 600_000)));
        library.scan();
        library.look_at(&[Running { file: "/games/One/game.exe".into(), started: Some(0) }]);
        library.look_at(&[]);
        let games = library.scan().games;
        let ended = time::iso(600_000).unwrap();
        assert_eq!((games[0].last_played.as_ref(), games[0].last_session.as_ref()), (Some(&ended), Some(&Session { ended: ended.clone(), minutes: 10 })));
        assert_eq!((games[1].last_played.as_ref(), games[1].last_session.as_ref()), (None, None));
    }

    /// A store with one game, whose file of achievements last changed at 9 minutes.
    struct Trophies {
        details: fn() -> Option<Result<GameDetails>>,
        unlocked: Vec<Achievement>,
    }

    impl StoreAdapter for Trophies {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            Store.scan()
        }

        fn details(&self, _: &str, _: Option<&str>) -> Option<Result<GameDetails>> {
            (self.details)()
        }

        fn achievement_records(&self) -> Vec<AchievementRecord> {
            [("1", 540_000), ("2", 540_000), ("1", -1)].map(|(id, changed)| AchievementRecord { file: id.into(), store_id: id.into(), changed }).into()
        }

        fn unlocked(&self, record: &AchievementRecord) -> Result<Vec<Achievement>> {
            assert_eq!((record.store_id.as_str(), record.changed), ("1", 540_000), "another game's, or not written since it opened");
            Ok(self.unlocked.clone())
        }
    }

    /// Plays Game 1 for its first ten minutes.
    fn after_playing(store: Trophies) -> Library {
        let library = Library::new(Arc::new(vec![Arc::new(store)]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        let library = library.timed_by(Sessions::new(Database::in_memory().unwrap(), Arc::new(|| 600_000)));
        library.scan();
        library.look_at(&[Running { file: "/games/One/game.exe".into(), started: Some(0) }]);
        assert_eq!(library.just_played(), None, "it's still open");
        library.look_at(&[]);
        library
    }

    #[test]
    fn says_what_was_unlocked_in_the_game_that_has_just_closed() {
        let at = |minutes: i64| time::iso(minutes * MINUTE).unwrap();
        let unlocked = |id: &str, minutes: i64| Achievement { picture: Some("a.jpg".into()), ..one(id, Some(&at(minutes)), None) };
        let library = after_playing(Trophies {
            details: || Some(Ok(details(vec![Achievement { rarity: Some(3.5), ..one("late", None, None) }]))),
            unlocked: vec![unlocked("before", -60), unlocked("early", 2), unlocked("late", 9), one("undated", None, None)],
        });
        let played = library.just_played().unwrap();
        assert_eq!((played.game.as_str(), played.minutes, &played.started, &played.ended, played.problem.as_str()), ("steam:1", 10, &at(0), &at(10), ""));
        let found: Vec<_> = played.achievements.unwrap().into_iter().map(|one| (one.id, one.rarity, one.picture)).collect();
        let picture = Some(achievement_picture(StoreId::Steam, "1", "a.jpg"));
        assert_eq!(found, [("late".to_owned(), Some(3.5), picture.clone()), ("early".to_owned(), None, picture)]);
        library.just_played_seen(600_000);
        assert_eq!(library.just_played(), None);
    }

    #[test]
    fn tells_no_new_achievements_from_none_at_all_and_not_knowing() {
        let after = |details| {
            let played = after_playing(Trophies { details, unlocked: vec![] }).just_played().unwrap();
            (played.achievements, played.problem)
        };
        assert_eq!(after(|| Some(Ok(details(vec![one("a", None, None)])))), (Some(vec![]), String::new()));
        assert_eq!(after(|| Some(Ok(details(vec![])))), (None, String::new()));
        assert_eq!(after(|| None), (None, "Aether can’t read achievements from Steam.".into()));
        assert!(after(|| Some(Err(Error::Missing))).1.contains("couldn’t be read"));
        assert!(after(|| Some(Ok(GameDetails { problem: Some("In use".into()), ..GameDetails::default() }))).1.contains("couldn’t be read"));
    }

    struct Shelf(StoreId, &'static [(&'static str, &'static str)]);

    impl StoreAdapter for Shelf {
        fn id(&self) -> StoreId {
            self.0
        }

        fn scan(&self) -> Result<StoreScan> {
            let game = |(id, name): &(&str, &str)| FoundGame { folder: Some(format!("/{}/{id}", self.0.id()).into()), minutes_played: Some(60), ..FoundGame::new(*id, *name, GameKind::Game) };
            Ok(StoreScan { found: true, games: self.1.iter().map(game).collect(), problems: vec![], ..StoreScan::default() })
        }
    }

    fn duplicates(db: &Database) -> Library {
        let stores: Vec<Arc<dyn StoreAdapter>> =
            vec![Arc::new(Shelf(StoreId::Steam, &[("1", "Quest"), ("2", "Other")])), Arc::new(Shelf(StoreId::Epic, &[("a", "Quest Deluxe")])), Arc::new(Shelf(StoreId::Gog, &[("x", "Quest: Complete"), ("y", "Other")]))];
        let library = Library::new(Arc::new(stores), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(()))).joined_by(Joins::new(db.clone()));
        let library = library.timed_by(Sessions::new(db.clone(), Arc::new(|| 600_000)));
        library.scan();
        library
    }

    /// Has one game at two stores, where only the first gives a total, and another that gives none.
    #[test]
    fn shows_what_aether_timed_only_where_the_store_gives_no_total() {
        struct Untotalled;
        impl StoreAdapter for Untotalled {
            fn id(&self) -> StoreId {
                StoreId::Epic
            }

            fn scan(&self) -> Result<StoreScan> {
                let game = |id: &str, name: &str| FoundGame { folder: Some(format!("/epic/{id}").into()), ..FoundGame::new(id, name, GameKind::Game) };
                Ok(StoreScan { found: true, games: vec![game("q", "Quest"), game("d", "Diner"), game("n", "New")], ..StoreScan::default() })
            }
        }
        let stores: Vec<Arc<dyn StoreAdapter>> = vec![Arc::new(Shelf(StoreId::Steam, &[("1", "Quest"), ("2", "Other")])), Arc::new(Untotalled)];
        let library = Library::new(Arc::new(stores), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(())));
        let library = library.timed_by(Sessions::new(Database::in_memory().unwrap(), Arc::new(|| 1_800_000_000_000)));
        library.scan();
        let play = |file: &str, minutes: i64| {
            library.look_at(&[Running { file: file.into(), started: Some(1_800_000_000_000 - minutes * MINUTE) }]);
            library.look_at(&[]);
        };
        play("/steam/2/game.exe", 25);
        let times = |id: &str| library.scan_again().games.into_iter().find(|game| game.id == id).map(|game| (game.minutes_played, game.minutes_timed, game.timed_stores, game.minutes_two_weeks)).unwrap();
        assert_eq!(times("steam:2"), (Some(60), 0, vec![], None), "Steam's total has the 25 minutes in it already");
        assert_eq!(times("steam:1"), (Some(60), 0, vec![StoreId::Epic], None));
        assert_eq!(times("epic:d"), (None, 0, vec![StoreId::Epic], None));

        play("/epic/d/game.exe", 40);
        play("/epic/q/game.exe", 15);
        assert_eq!(times("epic:d"), (Some(40), 40, vec![StoreId::Epic], Some(40)));
        assert_eq!(times("steam:1"), (Some(75), 15, vec![StoreId::Epic], Some(15)), "a different copy, so its time is added");
        assert_eq!(times("epic:n").0, None);
        assert_eq!((library.minutes_timed("epic:d"), library.minutes_timed("steam:2"), library.minutes_timed("gone")), (40, 0, 0));
        play("/steam/1/game.exe", 30);
        assert_eq!(times("steam:1").0, Some(75), "Steam's copy was played, and Steam counts that itself");
    }

    fn ids(library: &LibraryScan) -> Vec<&str> {
        library.games.iter().map(|game| game.id.as_str()).collect()
    }

    #[test]
    fn joins_cards_and_separates_them_again() {
        let db = Database::in_memory().unwrap();
        let library = duplicates(&db);
        assert_eq!(ids(&library.get()), ["steam:1", "steam:2", "epic:a", "gog:x"]);
        // Steam comes first, whichever card was open.
        let joined = library.join("epic:a", "steam:1");
        assert_eq!((joined.ok, joined.game.as_deref(), ids(&joined.library)), (true, Some("steam:1"), vec!["steam:1", "steam:2", "gog:x"]));
        let game = &joined.library.games[0];
        assert_eq!((game.name.as_str(), game.joined, game.minutes_played, &game.stores[..]), ("Quest", true, Some(120), &[StoreId::Steam, StoreId::Epic][..]));
        assert!(!joined.library.games[1].joined, "put together by name, not by the owner");
        let names: Vec<String> = library.by_every_name().into_iter().map(|game| game.name).collect();
        assert_eq!(names, ["Quest", "Other", "Quest Deluxe", "Quest: Complete"]);
        assert_eq!(ids(&duplicates(&db).get()), ["steam:1", "steam:2", "gog:x"], "kept after closing");

        // Undo only takes back the last one.
        assert_eq!(library.join("steam:1", "gog:x").library.games[0].stores.len(), 3);
        let undone = library.undo_joining("gog:x");
        assert_eq!((undone.game.as_deref(), ids(&undone.library)), (Some("gog:x"), vec!["steam:1", "steam:2", "gog:x"]));
        assert!(!library.undo_joining("gog:x").ok);

        assert_eq!(library.separate("steam:1").library.games.len(), 4);
        assert_eq!(library.undo_joining("steam:1").library.games.len(), 3);
    }

    #[test]
    fn never_joins_two_copies_from_one_store() {
        let library = duplicates(&Database::in_memory().unwrap());
        for (one, two) in [("steam:1", "steam:2"), ("steam:2", "gog:x"), ("steam:1", "steam:1"), ("steam:1", "epic:404")] {
            let result = library.join(one, two);
            assert!(!result.ok && !result.message.is_empty() && result.library.games.len() == 4, "{one} {two}");
        }
        assert!(!Library::new(Arc::new(vec![]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Ok(()))).undo_joining("steam:1").ok);
    }

    #[test]
    fn gives_each_card_its_own_last_session_after_separating() {
        let library = duplicates(&Database::in_memory().unwrap());
        library.join("steam:1", "epic:a");
        library.look_at(&[Running { file: "/epic/a/game.exe".into(), started: Some(0) }]);
        library.look_at(&[]);
        assert!(library.scan().games[0].last_session.is_some());
        let games = library.separate("steam:1").library.games;
        assert_eq!((games[0].last_session.is_some(), games[2].last_session.is_some()), (false, true));
    }

    #[test]
    fn puts_two_accounts_achievements_together() {
        let mine = details(vec![one("both", Some("2026-02"), None), one("theirs", None, Some(3.0)), one("neither", None, Some(3.0))]);
        let theirs = details(vec![one("both", Some("2026-01"), None), one("theirs", Some("2026-03"), None), one("neither", None, Some(7.0))]);
        let all = with_achievements(mine, theirs).achievements.unwrap();
        assert_eq!(all, [one("both", Some("2026-01"), None), one("theirs", Some("2026-03"), None), one("neither", None, Some(7.0))]);
    }

    #[test]
    fn says_so_when_one_accounts_couldnt_be_read() {
        let broken = GameDetails { problem: Some("Broken.".into()), ..GameDetails::default() };
        let all = with_achievements(details(vec![one("a", None, None)]), broken);
        assert_eq!((all.achievements, all.problem.as_deref()), (None, Some("Broken.")));
    }
}
