//! The owner's favourites, collections, hidden games, the ones pinned to Home, what to play next and their top 10. They are only ever kept here: no store is asked about its own, or told about these.

use std::sync::{Arc, Mutex};

use indexmap::IndexSet;
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::database::Database;
use crate::library::Library;
use crate::shared::{Collection, CollectionRules, LibraryGame, MarkColour, MarkIcon, OrderedList, ShelfChange, Shelves};
use crate::turns::lock;

/// In the letters the page counts, which is what its field allows.
pub const LONGEST_NAME: usize = 30;
/// How many games can be pinned to Home, so that the row stays short.
pub const MOST_PINNED: usize = 5;
/// How many games Play next and the top 10 can each have.
pub const MOST_LISTED: usize = 10;
/// The Library already has buttons with these names.
const TAKEN: [&str; 4] = ["All games", "Favourites", "Apps", "Hidden"];
const NOT_SAVED: &str = "Aether couldn’t save that. Close Aether, open it again, then try once more.";
const GONE: &str = "That collection isn’t there any more.";
const SMART: &str = "Aether chooses the games in a smart collection. Edit its rules instead.";

/// One that was deleted, so that it can be put back.
struct Deleted {
    id: i64,
    name: String,
    copies: Vec<String>,
    rules: Option<CollectionRules>,
    colour: Option<String>,
    icon: Option<String>,
}

/// Each game is kept by its stores' copies, because which copy comes first can change. A game is in a collection if any
/// of its copies is. Copies stay when their game leaves the library, so it's still there if the game comes back.
pub struct Collections {
    db: Database,
    library: Arc<Library>,
    /// Only the last one, until Aether closes.
    deleted: Mutex<Option<Deleted>>,
}

impl Collections {
    pub fn new(db: Database, library: Arc<Library>) -> Self {
        Self { db, library, deleted: Mutex::default() }
    }

    /// Only has games that are in the library now.
    pub fn get(&self) -> Shelves {
        let ids = self.library.ids_by_copy();
        let games = |copies: Vec<String>| copies.iter().filter_map(|copy| ids.get(copy).cloned()).collect::<IndexSet<_>>().into_iter().collect();
        let read = self.db.with(|db| {
            let favourites = copies_in(db, "SELECT copy FROM favourite ORDER BY rowid", None)?;
            let hidden = copies_in(db, "SELECT copy FROM hidden_copy ORDER BY rowid", None)?;
            let pinned = copies_in(db, "SELECT copy FROM pinned_copy ORDER BY rowid", None)?;
            let mut collections: Vec<Collection> = db
                .prepare("SELECT id, name, rules, colour, icon FROM collection ORDER BY place, id")?
                .query_map([], |row| Ok(Collection { id: row.get(0)?, name: row.get(1)?, games: Vec::new(), rules: read_rules(row.get(2)?), colour: read_mark(row.get(3)?), icon: read_mark(row.get(4)?) }))?
                .collect::<rusqlite::Result<_>>()?;
            for one in &mut collections {
                one.games = games(copies_of(db, one.id)?);
            }
            let [next, top] = [listed(db, OrderedList::Next)?, listed(db, OrderedList::Top)?];
            Ok((favourites, collections, hidden, pinned, next, top))
        });
        let (favourites, collections, hidden, pinned, next, top) = read.unwrap_or_default();
        Shelves { favourites: games(favourites), collections, hidden: games(hidden), pinned: games(pinned), next: games(next), top: games(top) }
    }

    /// Every game in the library but the hidden ones.
    pub fn games_to_show(&self) -> Vec<LibraryGame> {
        let hidden = self.get().hidden;
        self.library.get().games.into_iter().filter(|game| !hidden.contains(&game.id)).collect()
    }

    /// Hides games or shows them again. Nothing is uninstalled and no store is told. All of them change, or none do.
    pub fn set_hidden(&self, games: &[String], on: bool) -> ShelfChange {
        let copies: Vec<String> = games.iter().flat_map(|game| self.library.copy_ids(game)).collect();
        if copies.is_empty() {
            return self.failed("Aether can’t find that game any more. Scan again in Settings.");
        }
        self.change(None, |db| {
            for copy in &copies {
                db.execute(if on { "INSERT OR IGNORE INTO hidden_copy (copy) VALUES (?)" } else { "DELETE FROM hidden_copy WHERE copy = ?" }, [copy])?;
            }
            Ok(())
        })
    }

    pub fn set_favourite(&self, game: &str, on: bool) -> ShelfChange {
        let copies = self.library.copy_ids(game);
        if copies.is_empty() {
            return self.failed("Aether can’t find that game any more. Scan again in Settings.");
        }
        self.change(None, |db| {
            for copy in &copies {
                db.execute(if on { "INSERT OR IGNORE INTO favourite (copy) VALUES (?)" } else { "DELETE FROM favourite WHERE copy = ?" }, [copy])?;
            }
            Ok(())
        })
    }

    /// Keeps a game at the top of Home. Hidden ones don't count towards the most there can be, because Home leaves them out.
    pub fn set_pinned(&self, game: &str, on: bool) -> ShelfChange {
        let copies = self.library.copy_ids(game);
        if copies.is_empty() {
            return self.failed("Aether can’t find that game any more. Scan again in Settings.");
        }
        let Shelves { pinned, hidden, .. } = self.get();
        if on && pinned.iter().all(|one| one != game) && pinned.iter().filter(|one| !hidden.contains(one)).count() >= MOST_PINNED {
            return self.failed(format!("You can pin up to {MOST_PINNED} games to Home. Unpin one first, from its own page or by right-clicking it in your library."));
        }
        self.change(None, |db| {
            for copy in &copies {
                db.execute(if on { "INSERT OR IGNORE INTO pinned_copy (copy) VALUES (?)" } else { "DELETE FROM pinned_copy WHERE copy = ?" }, [copy])?;
            }
            Ok(())
        })
    }

    /// Puts a game at a place in one of the owner's lists, counted from 0 among the games there without it. None takes it out.
    pub fn place(&self, list: OrderedList, game: &str, at: Option<usize>) -> ShelfChange {
        let copies = self.library.copy_ids(game);
        if copies.is_empty() {
            return self.failed("Aether can’t find that game any more. Scan again in Settings.");
        }
        let shelves = self.get();
        let (there, name) = match list {
            OrderedList::Next => (&shelves.next, "Play next"),
            OrderedList::Top => (&shelves.top, "Your top 10"),
        };
        if at.is_some() && there.iter().all(|one| one != game) && there.iter().filter(|one| !shelves.hidden.contains(one)).count() >= MOST_LISTED {
            return self.failed(format!("{name} has room for {MOST_LISTED} games. Take one off first."));
        }
        let ids = self.library.ids_by_copy();
        self.change(None, |db| {
            // Copies whose game isn't in the library now keep their place, for when it comes back.
            let mut order: Vec<String> = listed(db, list)?.into_iter().filter(|copy| !copies.contains(copy)).collect();
            if let Some(at) = at {
                let others: IndexSet<&String> = order.iter().filter_map(|copy| ids.get(copy)).collect();
                let before = others.get_index(at).and_then(|id| order.iter().position(|copy| ids.get(copy) == Some(*id)));
                let before = before.unwrap_or(order.len());
                order.splice(before..before, copies.iter().cloned());
            }
            db.execute("DELETE FROM listed_copy WHERE list = ?", [list_name(list)])?;
            for (place, copy) in (0i64..).zip(&order) {
                db.execute("INSERT INTO listed_copy (list, copy, place) VALUES (?, ?, ?)", params![list_name(list), copy, place])?;
            }
            Ok(())
        })
    }

    /// Uses the collection with this name if there is one already. `game` goes straight into it.
    pub fn create(&self, name: &str, game: Option<&str>) -> ShelfChange {
        let name = match checked(name) {
            Ok(name) => name,
            Err(problem) => return self.failed(problem),
        };
        let copies = game.map(|game| self.library.copy_ids(game)).unwrap_or_default();
        if !copies.is_empty() && self.db.with(|db| named(db, &name)?.map_or(Ok(false), |id| is_smart(db, id))).unwrap_or(false) {
            return self.failed(SMART);
        }
        let mut made = None;
        let result = self.db.in_one_go(|db| {
            let id = match named(db, &name)? {
                Some(id) => id,
                None => {
                    db.execute("INSERT INTO collection (name, place) SELECT ?, coalesce(max(place), 0) + 1 FROM collection", [&name])?;
                    db.last_insert_rowid()
                }
            };
            made = Some(id);
            add(db, id, &copies)
        });
        if result.is_err() { self.failed(NOT_SAVED) } else { self.worked(made) }
    }

    /// One that fills itself. It never takes over a collection that is already there.
    pub fn create_smart(&self, name: &str) -> ShelfChange {
        let name = match checked(name) {
            Ok(name) => name,
            Err(problem) => return self.failed(problem),
        };
        match self.db.with(|db| named(db, &name)) {
            Ok(None) => {}
            Ok(Some(_)) => return self.failed(taken(&name)),
            Err(_) => return self.failed(NOT_SAVED),
        }
        let made = self.db.with(|db| {
            db.execute("INSERT INTO collection (name, place, rules) SELECT ?, coalesce(max(place), 0) + 1, ? FROM collection", params![name, written(&CollectionRules::default())])?;
            Ok(db.last_insert_rowid())
        });
        made.map_or_else(|_| self.failed(NOT_SAVED), |id| self.worked(Some(id)))
    }

    /// Only for a smart one, so that the games the owner chose for another can't be lost.
    pub fn set_rules(&self, id: i64, rules: &CollectionRules) -> ShelfChange {
        match self.db.with(|db| db.execute("UPDATE collection SET rules = ? WHERE id = ? AND rules IS NOT NULL", params![written(rules), id])) {
            Ok(0) => self.failed(GONE),
            Ok(_) => self.worked(Some(id)),
            Err(_) => self.failed(NOT_SAVED),
        }
    }

    pub fn rename(&self, id: i64, name: &str) -> ShelfChange {
        let name = match checked(name) {
            Ok(name) => name,
            Err(problem) => return self.failed(problem),
        };
        match self.db.with(|db| named(db, &name)) {
            Ok(Some(other)) if other != id => return self.failed(taken(&name)),
            Err(_) => return self.failed(NOT_SAVED),
            Ok(_) => {}
        }
        match self.db.with(|db| db.execute("UPDATE collection SET name = ? WHERE id = ?", params![name, id])) {
            Ok(0) => self.failed(GONE),
            Ok(_) => self.worked(Some(id)),
            Err(_) => self.failed(NOT_SAVED),
        }
    }

    /// Its colour and small picture, which only Aether shows. None takes one away.
    pub fn mark(&self, id: i64, colour: Option<MarkColour>, icon: Option<MarkIcon>) -> ShelfChange {
        match self.db.with(|db| db.execute("UPDATE collection SET colour = ?, icon = ? WHERE id = ?", params![written_mark(colour), written_mark(icon), id])) {
            Ok(0) => self.failed(GONE),
            Ok(_) => self.worked(Some(id)),
            Err(_) => self.failed(NOT_SAVED),
        }
    }

    /// Its games stay in the library. It can be put back until another is deleted or Aether closes.
    pub fn delete(&self, id: i64) -> ShelfChange {
        let mut deleted = lock(&self.deleted);
        let found = self.db.with(|db| {
            let found = db
                .query_row("SELECT name, rules, colour, icon FROM collection WHERE id = ?", [id], |row| Ok(Deleted { id, name: row.get(0)?, copies: Vec::new(), rules: read_rules(row.get(1)?), colour: row.get(2)?, icon: row.get(3)? }))
                .optional()?;
            found.map(|found| Ok(Deleted { copies: copies_of(db, id)?, ..found })).transpose()
        });
        let found = match found {
            Ok(Some(found)) => found,
            Ok(None) => return self.failed(GONE),
            Err(_) => return self.failed(NOT_SAVED),
        };
        let removed = self.db.in_one_go(|db| {
            db.execute("DELETE FROM collection_copy WHERE collection = ?", [id])?;
            db.execute("DELETE FROM collection WHERE id = ?", [id])?;
            Ok(())
        });
        if removed.is_err() {
            return self.failed(NOT_SAVED);
        }
        *deleted = Some(found);
        self.worked(None)
    }

    /// Puts back the last one that was deleted, at the end of the list.
    pub fn restore(&self, id: i64) -> ShelfChange {
        let mut deleted = lock(&self.deleted);
        let Some(last) = deleted.as_ref().filter(|last| last.id == id) else { return self.failed(GONE) };
        // Games can go back into one with the same name, but rules can't be mixed with games or other rules.
        match self.db.with(|db| named(db, &last.name)?.map_or(Ok(false), |other| Ok(last.rules.is_some() || is_smart(db, other)?))) {
            Ok(false) => {}
            Ok(true) => return self.failed(format!("Aether can’t put {} back, because you have another collection with that name now.", last.name)),
            Err(_) => return self.failed(NOT_SAVED),
        }
        let mut back = None;
        let result = self.db.in_one_go(|db| {
            // One with the same name may have been made since.
            let place = named(db, &last.name)?;
            if place.is_none() {
                db.execute("INSERT INTO collection (id, name, place, rules, colour, icon) SELECT ?, ?, coalesce(max(place), 0) + 1, ?, ?, ? FROM collection", params![last.id, last.name, last.rules.as_ref().map(written), last.colour, last.icon])?;
            }
            back = Some(place.unwrap_or(last.id));
            add(db, place.unwrap_or(last.id), &last.copies)
        });
        if result.is_err() {
            return self.failed(NOT_SAVED);
        }
        *deleted = None;
        self.worked(back)
    }

    pub fn put(&self, id: i64, game: &str, on: bool) -> ShelfChange {
        let copies = self.library.copy_ids(game);
        if copies.is_empty() {
            return self.failed("Aether can’t find that game any more. Scan again in Settings.");
        }
        match self.db.with(|db| db.query_row("SELECT rules IS NOT NULL FROM collection WHERE id = ?", [id], |row| row.get(0)).optional()) {
            Ok(Some(false)) => {}
            Ok(Some(true)) => return self.failed(SMART),
            Ok(None) => return self.failed(GONE),
            Err(_) => return self.failed(NOT_SAVED),
        }
        self.change(Some(id), |db| {
            if on {
                return add(db, id, &copies);
            }
            for copy in &copies {
                db.execute("DELETE FROM collection_copy WHERE collection = ? AND copy = ?", params![id, copy])?;
            }
            Ok(())
        })
    }

    fn change(&self, id: Option<i64>, change: impl FnOnce(&Transaction) -> rusqlite::Result<()>) -> ShelfChange {
        if self.db.in_one_go(change).is_err() { self.failed(NOT_SAVED) } else { self.worked(id) }
    }

    fn worked(&self, collection: Option<i64>) -> ShelfChange {
        ShelfChange { ok: true, message: String::new(), shelves: self.get(), collection }
    }

    fn failed(&self, message: impl Into<String>) -> ShelfChange {
        ShelfChange { ok: false, message: message.into(), shelves: self.get(), collection: None }
    }
}

/// The name without spaces around it or anything that can't be seen, or why it can't be used.
fn checked(name: &str) -> Result<String, String> {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ").replace(char::is_control, "");
    if name.is_empty() {
        return Err("Type a name for the collection first.".into());
    }
    if name.encode_utf16().count() > LONGEST_NAME {
        return Err(format!("That name is too long. Use up to {LONGEST_NAME} letters."));
    }
    match TAKEN.iter().find(|taken| same(taken, &name)) {
        Some(taken) => Err(format!("Aether already uses the name {taken}. Choose another name.")),
        None => Ok(name),
    }
}

fn taken(name: &str) -> String {
    format!("You already have a collection called {name}. Choose another name.")
}

fn written(rules: &CollectionRules) -> String {
    serde_json::to_string(rules).unwrap_or_else(|_| "{}".into())
}

/// Rules that can't be read become no rules, so that the collection is still there to put right.
fn read_rules(rules: Option<String>) -> Option<CollectionRules> {
    rules.map(|rules| serde_json::from_str(&rules).unwrap_or_default())
}

/// One that can't be read is left out, as if it was never chosen.
fn read_mark<T: DeserializeOwned>(mark: Option<String>) -> Option<T> {
    serde_json::from_value(mark?.into()).ok()
}

fn written_mark(mark: Option<impl Serialize>) -> Option<String> {
    serde_json::to_value(mark?).ok()?.as_str().map(str::to_owned)
}

fn is_smart(db: &Connection, id: i64) -> rusqlite::Result<bool> {
    db.query_row("SELECT rules IS NOT NULL FROM collection WHERE id = ?", [id], |row| row.get(0))
}

fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

/// Compared here because SQLite only knows the capitals of English letters.
fn named(db: &Connection, name: &str) -> rusqlite::Result<Option<i64>> {
    let all: Vec<(i64, String)> = db.prepare("SELECT id, name FROM collection")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    Ok(all.into_iter().find(|(_, other)| same(other, name)).map(|(id, _)| id))
}

fn add(db: &Connection, id: i64, copies: &[String]) -> rusqlite::Result<()> {
    for copy in copies {
        db.execute("INSERT OR IGNORE INTO collection_copy (collection, copy) VALUES (?, ?)", params![id, copy])?;
    }
    Ok(())
}

fn copies_of(db: &Connection, id: i64) -> rusqlite::Result<Vec<String>> {
    copies_in(db, "SELECT copy FROM collection_copy WHERE collection = ? ORDER BY rowid", Some(id))
}

fn list_name(list: OrderedList) -> &'static str {
    match list {
        OrderedList::Next => "next",
        OrderedList::Top => "top",
    }
}

/// The copies in one of the owner's lists, in order.
fn listed(db: &Connection, list: OrderedList) -> rusqlite::Result<Vec<String>> {
    db.prepare("SELECT copy FROM listed_copy WHERE list = ? ORDER BY place")?.query_map([list_name(list)], |row| row.get(0))?.collect()
}

fn copies_in(db: &Connection, ask: &str, id: Option<i64>) -> rusqlite::Result<Vec<String>> {
    db.prepare(ask)?.query_map(rusqlite::params_from_iter(id), |row| row.get(0))?.collect()
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, Ordering};

    use super::*;
    use crate::Result;
    use crate::library::{OwnedBy, OwnedGames};
    use crate::shared::{GameKind, PlayedRule, StoreId};
    use crate::stores::{FoundGame, StoreAdapter, StoreScan};

    /// "Both" is in each store, so its id is Steam's until Steam is hidden.
    struct Store(StoreId, &'static [(&'static str, &'static str)]);

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            self.0
        }

        fn scan(&self) -> Result<StoreScan> {
            Ok(StoreScan { found: true, games: self.1.iter().map(|(id, name)| FoundGame::new(*id, *name, GameKind::Game)).collect(), problems: vec![], ..StoreScan::default() })
        }
    }

    #[derive(Default)]
    struct SteamHidden(AtomicBool);

    impl OwnedGames for SteamHidden {
        fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, store: StoreId) -> bool {
            store == StoreId::Steam && self.0.load(Ordering::SeqCst)
        }
    }

    struct Setup {
        hidden: Arc<SteamHidden>,
        library: Arc<Library>,
        all: Collections,
    }

    fn setup_with(db: Database) -> Setup {
        setup_of(db, &[("1", "Both"), ("2", "Only Steam")], &[("9", "Both")])
    }

    fn setup_of(db: Database, steam: &'static [(&'static str, &'static str)], gog: &'static [(&'static str, &'static str)]) -> Setup {
        let hidden = Arc::new(SteamHidden::default());
        let stores: Vec<Arc<dyn StoreAdapter>> = vec![Arc::new(Store(StoreId::Steam, steam)), Arc::new(Store(StoreId::Gog, gog))];
        let library = Arc::new(Library::new(Arc::new(stores), hidden.clone(), Arc::new(|_| Ok(())), Box::new(|_| Ok(()))));
        library.scan();
        Setup { hidden, all: Collections::new(db, Arc::clone(&library)), library }
    }

    fn setup() -> Setup {
        setup_with(Database::in_memory().unwrap())
    }

    fn hide_steam(setup: &Setup, hide: bool) {
        setup.hidden.0.store(hide, Ordering::SeqCst);
        setup.library.scan();
    }

    #[test]
    fn keeps_favourites_and_collections_after_closing() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let first = setup_with(Database::open(&file).unwrap());
        assert_eq!(first.all.get(), Shelves::default());
        assert!(first.all.set_favourite("steam:2", true).ok);
        let made = first.all.create("  Play   with friends ", Some("steam:1"));
        assert!(made.ok);
        let expected = Shelves { favourites: vec!["steam:2".into()], collections: vec![Collection { id: made.collection.unwrap(), name: "Play with friends".into(), games: vec!["steam:1".into()], rules: None, colour: None, icon: None }], hidden: vec![], pinned: vec![], ..Shelves::default() };
        assert_eq!(made.shelves, expected);
        assert_eq!(setup_with(Database::open(&file).unwrap()).all.get(), expected);
    }

    #[test]
    fn stars_and_unstars_a_game_once_however_often_it_is_asked() {
        let setup = setup();
        setup.all.set_favourite("steam:1", true);
        assert_eq!(setup.all.set_favourite("steam:1", true).shelves.favourites, ["steam:1"]);
        assert!(setup.all.set_favourite("steam:1", false).shelves.favourites.is_empty());
        let missing = setup.all.set_favourite("steam:404", true);
        assert!(!missing.ok && missing.shelves.favourites.is_empty());
    }

    #[test]
    fn hides_games_and_shows_them_again() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let first = setup_with(Database::open(&file).unwrap());
        let id = first.all.create("Later", Some("steam:1")).collection.unwrap();
        let both = ["steam:1".to_owned(), "steam:2".to_owned()];
        assert_eq!(first.all.set_hidden(&both, true).shelves.hidden, both);
        assert_eq!(first.all.set_hidden(&both, true).shelves.hidden, both, "hiding twice changes nothing");
        assert!(first.all.games_to_show().is_empty());
        assert_eq!(first.library.get().games.len(), 2, "they are still in the library");

        let again = setup_with(Database::open(&file).unwrap());
        assert_eq!(again.all.get().hidden, both, "kept after closing");
        assert_eq!(again.all.get().collections[0].games, ["steam:1"], "still in its collection {id}");
        assert_eq!(again.all.set_hidden(&both[1..], false).shelves.hidden, ["steam:1"]);
        assert_eq!(again.all.games_to_show().iter().map(|game| game.id.as_str()).collect::<Vec<_>>(), ["steam:2"]);
        assert!(!again.all.set_hidden(&["steam:404".into()], true).ok && !again.all.set_hidden(&[], true).ok);
    }

    #[test]
    fn keeps_a_game_hidden_when_another_copy_comes_first() {
        let setup = setup();
        setup.all.set_hidden(&["steam:1".into()], true);
        hide_steam(&setup, true);
        assert_eq!(setup.all.get().hidden, ["gog:9"]);
        assert!(setup.all.set_hidden(&["gog:9".into()], false).shelves.hidden.is_empty());
    }

    #[test]
    fn pins_games_to_home_and_remembers_them() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let first = setup_with(Database::open(&file).unwrap());
        first.all.set_pinned("steam:2", true);
        assert_eq!(first.all.set_pinned("steam:1", true).shelves.pinned, ["steam:2", "steam:1"], "in the order they were pinned");
        assert!(first.all.set_pinned("steam:1", true).ok, "pinning twice changes nothing");

        let again = setup_with(Database::open(&file).unwrap());
        assert_eq!(again.all.get().pinned, ["steam:2", "steam:1"], "kept after closing");
        hide_steam(&again, true);
        assert_eq!(again.all.get().pinned, ["gog:9"]);
        hide_steam(&again, false);
        assert_eq!(again.all.set_pinned("steam:1", false).shelves.pinned, ["steam:2"]);
        assert!(!again.all.set_pinned("steam:404", true).ok);
    }

    #[test]
    fn keeps_the_owners_lists_in_order() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let games: &[(&str, &str)] = &[("1", "Both"), ("2", "B"), ("3", "C")];
        let first = setup_of(Database::open(&file).unwrap(), games, &[("9", "Both")]);
        for id in ["steam:1", "steam:2", "steam:3"] {
            assert!(first.all.place(OrderedList::Top, id, Some(99)).ok);
        }
        assert_eq!(first.all.place(OrderedList::Top, "steam:3", Some(0)).shelves.top, ["steam:3", "steam:1", "steam:2"], "to the start");
        assert_eq!(first.all.place(OrderedList::Top, "steam:3", Some(1)).shelves.top, ["steam:1", "steam:3", "steam:2"], "one down, past a game with two copies");
        assert_eq!(first.all.place(OrderedList::Next, "steam:2", Some(0)).shelves.next, ["steam:2"], "each list is its own");

        let again = setup_of(Database::open(&file).unwrap(), games, &[("9", "Both")]);
        assert_eq!(again.all.get().top, ["steam:1", "steam:3", "steam:2"], "kept after closing");
        hide_steam(&again, true);
        assert_eq!(again.all.get().top, ["gog:9"]);
        hide_steam(&again, false);
        assert_eq!(again.all.get().top, ["steam:1", "steam:3", "steam:2"], "games that were away come back to their places");
        assert_eq!(again.all.place(OrderedList::Top, "steam:1", None).shelves.top, ["steam:3", "steam:2"]);
        assert!(!again.all.place(OrderedList::Top, "steam:404", Some(0)).ok);
    }

    #[test]
    fn keeps_the_place_of_a_game_that_is_away_while_others_move() {
        let setup = setup_of(Database::in_memory().unwrap(), &[("2", "B")], &[("7", "G"), ("8", "H")]);
        for id in ["gog:7", "steam:2", "gog:8"] {
            setup.all.place(OrderedList::Next, id, Some(99));
        }
        hide_steam(&setup, true);
        assert_eq!(setup.all.place(OrderedList::Next, "gog:8", Some(0)).shelves.next, ["gog:8", "gog:7"]);
        hide_steam(&setup, false);
        assert_eq!(setup.all.get().next, ["gog:8", "gog:7", "steam:2"]);
    }

    #[test]
    fn holds_ten_games_in_each_list() {
        let games: &[(&str, &str)] = &[("1", "A"), ("2", "B"), ("3", "C"), ("4", "D"), ("5", "E"), ("6", "F"), ("7", "G"), ("8", "H"), ("9", "I"), ("10", "J"), ("11", "K")];
        let setup = setup_of(Database::in_memory().unwrap(), games, &[]);
        for id in 1..=10 {
            assert!(setup.all.place(OrderedList::Next, &format!("steam:{id}"), Some(99)).ok);
        }
        let full = setup.all.place(OrderedList::Next, "steam:11", Some(0));
        assert!(!full.ok && full.message.contains("room for 10") && full.shelves.next.len() == 10);
        assert!(setup.all.place(OrderedList::Next, "steam:10", Some(0)).ok, "one already there can still move");
        setup.all.set_hidden(&["steam:1".into()], true);
        assert!(setup.all.place(OrderedList::Next, "steam:11", Some(0)).ok, "a hidden one leaves room");
    }

    #[test]
    fn pins_only_a_few_games() {
        let setup = setup_of(Database::in_memory().unwrap(), &[("1", "A"), ("2", "B"), ("3", "C"), ("4", "D"), ("5", "E"), ("6", "F")], &[]);
        for id in 1..=5 {
            assert!(setup.all.set_pinned(&format!("steam:{id}"), true).ok);
        }
        let full = setup.all.set_pinned("steam:6", true);
        assert!(!full.ok && full.message.contains("up to 5") && full.shelves.pinned.len() == 5);
        setup.all.set_hidden(&["steam:1".into()], true);
        assert!(setup.all.set_pinned("steam:6", true).ok, "a hidden one leaves room");
    }

    #[test]
    fn follows_a_game_when_a_store_is_hidden_and_shown_again() {
        let setup = setup();
        let id = setup.all.create("Later", Some("steam:1")).collection.unwrap();
        setup.all.put(id, "steam:2", true);
        setup.all.set_favourite("steam:1", true);
        hide_steam(&setup, true);
        let hidden = setup.all.get();
        assert_eq!((&hidden.favourites[..], &hidden.collections[0].games[..]), (&["gog:9".to_owned()][..], &["gog:9".to_owned()][..]));
        hide_steam(&setup, false);
        assert_eq!(setup.all.get().collections[0].games, ["steam:1", "steam:2"]);
        assert!(setup.all.put(id, "steam:1", false).ok);
        hide_steam(&setup, true);
        assert!(setup.all.get().collections[0].games.is_empty(), "every copy was taken out");
    }

    #[test]
    fn uses_one_collection_for_one_name() {
        let setup = setup();
        let first = setup.all.create("Été", None).collection;
        let again = setup.all.create("éTÉ", Some("steam:2"));
        assert_eq!((again.collection, again.shelves.collections.len()), (first, 1));
        assert_eq!(again.shelves.collections[0].games, ["steam:2"]);

        let other = setup.all.create("Other", None).collection.unwrap();
        let taken = setup.all.rename(other, "été");
        assert!(!taken.ok && taken.message.contains("already have"));
        assert_eq!(setup.all.rename(other, "OTHER").shelves.collections[1].name, "OTHER");
        assert!(!setup.all.rename(404, "New").ok);
    }

    #[test]
    fn refuses_names_that_cant_be_used() {
        let setup = setup();
        for name in ["", "  \n ", "favourites", "APPS", "hidden", &"a".repeat(LONGEST_NAME + 1)] {
            assert!(!setup.all.create(name, None).ok, "{name:?}");
        }
        assert!(setup.all.create(&"a".repeat(LONGEST_NAME), None).ok);
        assert_eq!(setup.all.get().collections.len(), 1);
    }

    #[test]
    fn puts_a_deleted_collection_back_with_everything_in_it() {
        let setup = setup();
        let id = setup.all.create("Later", Some("steam:1")).collection.unwrap();
        setup.all.put(id, "steam:2", true);
        let before = setup.all.get();
        // Even games that aren't in the library now.
        hide_steam(&setup, true);
        assert!(setup.all.delete(id).shelves.collections.is_empty());
        assert_eq!(setup.library.get().games.len(), 1, "no game was touched");
        assert!(!setup.all.put(id, "gog:9", true).ok && !setup.all.delete(id).ok);
        assert_eq!(setup.all.restore(id).collection, Some(id));
        hide_steam(&setup, false);
        assert_eq!(setup.all.get(), before);
        assert!(!setup.all.restore(id).ok, "it's already back");
    }

    #[test]
    fn puts_games_back_into_a_new_collection_with_the_same_name() {
        let setup = setup();
        let id = setup.all.create("Later", Some("steam:1")).collection.unwrap();
        setup.all.delete(id);
        let new = setup.all.create("Later", Some("steam:2")).collection.unwrap();
        assert_ne!(new, id);
        let back = setup.all.restore(id);
        assert_eq!((back.collection, back.shelves.collections.len(), back.shelves.collections[0].games.len()), (Some(new), 1, 2));
    }

    #[test]
    fn keeps_the_rules_of_a_smart_collection() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let first = setup_with(Database::open(&file).unwrap());
        let made = first.all.create_smart("Co-op tonight");
        let id = made.collection.unwrap();
        assert_eq!(made.shelves.collections[0].rules, Some(CollectionRules::default()));
        let rules = CollectionRules { installed: Some(true), played: Some(PlayedRule::Never), stores: vec![StoreId::Steam, StoreId::Own], tags: vec!["co-op".into()] };
        assert!(first.all.set_rules(id, &rules).ok);
        let expected = Collection { id, name: "Co-op tonight".into(), games: vec![], rules: Some(rules), colour: None, icon: None };
        let again = setup_with(Database::open(&file).unwrap());
        assert_eq!(again.all.get().collections, std::slice::from_ref(&expected));

        assert_eq!(again.all.rename(id, "Tonight").shelves.collections[0].rules, expected.rules);
        assert!(again.all.delete(id).shelves.collections.is_empty());
        assert_eq!(again.all.restore(id).shelves.collections, [Collection { name: "Tonight".into(), ..expected }]);
    }

    #[test]
    fn marks_a_collection_with_a_colour_and_a_picture() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("aether.db");
        let first = setup_with(Database::open(&file).unwrap());
        let id = first.all.create("Later", None).collection.unwrap();
        assert!(first.all.mark(id, Some(MarkColour::Teal), Some(MarkIcon::Heart)).ok);
        let marks = |all: &Collections| all.get().collections.iter().map(|one| (one.colour, one.icon)).collect::<Vec<_>>();
        let again = setup_with(Database::open(&file).unwrap());
        assert_eq!(marks(&again.all), [(Some(MarkColour::Teal), Some(MarkIcon::Heart))], "kept after closing");
        again.all.delete(id);
        again.all.restore(id);
        assert_eq!(marks(&again.all), [(Some(MarkColour::Teal), Some(MarkIcon::Heart))], "and after Undo");

        again.all.mark(id, None, Some(MarkIcon::Moon));
        assert_eq!(marks(&again.all), [(None, Some(MarkIcon::Moon))]);
        again.all.db.with(|db| db.execute("UPDATE collection SET icon = 'spaceship'", [])).unwrap();
        assert_eq!(marks(&again.all), [(None, None)], "one from a newer Aether is left out");
        assert!(!again.all.mark(404, None, None).ok);
    }

    #[test]
    fn never_mixes_rules_with_games_the_owner_chose() {
        let setup = setup();
        let chosen = setup.all.create("Later", Some("steam:1")).collection.unwrap();
        assert!(!setup.all.create_smart("LATER").ok);
        assert!(!setup.all.set_rules(chosen, &CollectionRules::default()).ok);
        let smart = setup.all.create_smart("Smart").collection.unwrap();
        assert!(!setup.all.put(smart, "steam:1", true).ok && !setup.all.create("smart", Some("steam:1")).ok);

        setup.all.delete(chosen);
        let other = setup.all.create_smart("Later").collection.unwrap();
        let clash = setup.all.restore(chosen);
        assert!(!clash.ok && clash.message.contains("Later"));
        setup.all.rename(other, "Other");
        assert_eq!(setup.all.restore(chosen).shelves.collections.last().unwrap().games, ["steam:1"], "nothing was lost");
        assert!(setup.all.get().collections.iter().filter(|one| one.rules.is_some()).all(|one| one.games.is_empty()));
    }

    #[test]
    fn keeps_a_smart_collection_whose_rules_cant_be_read() {
        let setup = setup();
        let id = setup.all.create_smart("Later").collection.unwrap();
        for damaged in ["", "[]", r#"{"played":"sometimes"}"#] {
            setup.all.db.with(|db| db.execute("UPDATE collection SET rules = ?", [damaged])).unwrap();
            assert_eq!(setup.all.get().collections[0].rules, Some(CollectionRules::default()), "{damaged:?}");
        }
        assert!(setup.all.set_rules(id, &CollectionRules { installed: Some(false), ..CollectionRules::default() }).ok);
    }

    #[test]
    fn says_so_if_nothing_can_be_saved() {
        let setup = setup_with(Database::unavailable());
        let results = [setup.all.set_pinned("steam:1", true), setup.all.set_hidden(&["steam:1".into()], true), setup.all.set_favourite("steam:1", true), setup.all.create("Later", None), setup.all.create_smart("Later"), setup.all.set_rules(1, &CollectionRules::default()), setup.all.rename(1, "New"), setup.all.mark(1, None, None), setup.all.delete(1), setup.all.put(1, "steam:1", true)];
        assert!(results.iter().all(|result| !result.ok && result.message == NOT_SAVED && result.shelves == Shelves::default()));
    }
}
