//! Stardust, which Nimbus gets for each achievement the owner unlocks, and what it unlocks for him.
//! Achievements are the only way to get any: nothing here, or anywhere else, adds it for another reason. It is only in Aether and never connects.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use rusqlite::params;
use serde_json::json;

use crate::database::Database;
use crate::library::Library;
use crate::profile::Profiles;
use crate::settings;
use crate::shared::{NimbusItem, Stardust, StardustChange};
use crate::time::{self, Clock};
use crate::turns::lock;

/// Whether achievements from before Aether started counting are worth any. They are written down either way, so this can change later.
const EARLY_COUNTS: bool = true;
/// When Aether started counting, in milliseconds since 1970.
const SINCE: &str = "stardust_since";
/// Any number of these can be in his room at once. Everything else takes the place of what was there.
const THING: &str = "thing";

struct Kind {
    id: &'static str,
    place: &'static str,
    price: u32,
}

const fn item(id: &'static str, place: &'static str, price: u32) -> Kind {
    Kind { id, place, price }
}

/// In the order they show. Their names and pictures are in `src/renderer/lib/stardust.ts`. Never use an id again for something else.
const KINDS: [Kind; 26] = [
    item("beanie", "head", 150),
    item("cap", "head", 200),
    item("flower-crown", "head", 300),
    item("top-hat", "head", 500),
    item("wizard-hat", "head", 800),
    item("crown", "head", 1500),
    item("round-glasses", "face", 150),
    item("sunglasses", "face", 300),
    item("star-glasses", "face", 600),
    item("bow-tie", "neck", 150),
    item("scarf", "neck", 250),
    item("medal", "neck", 700),
    item("red-cape", "cape", 300),
    item("green-cape", "cape", 300),
    item("night-cape", "cape", 900),
    item("plant", THING, 150),
    item("lamp", THING, 250),
    item("record-player", THING, 450),
    item("fish-tank", THING, 700),
    item("telescope", THING, 900),
    item("arcade", THING, 1200),
    item("striped-wall", "wall", 200),
    item("starry-wall", "wall", 600),
    item("rainbow-rug", "rug", 400),
    item("night-rug", "rug", 250),
    item("cloud-bed", "bed", 600),
];

/// How much an achievement is worth, from the share of players who have it. The page says the same, in `src/renderer/lib/stardust.ts`.
fn worth(rarity: Option<f64>) -> u32 {
    match rarity {
        Some(share) if share < 5.0 => 80,
        Some(share) if share < 20.0 => 40,
        Some(share) if share < 50.0 => 20,
        _ => 10,
    }
}

/// The last thing unlocked, and what it took the place of.
type Last = Option<(&'static Kind, Vec<String>)>;

pub struct StardustBook {
    db: Database,
    library: Arc<Library>,
    profiles: Arc<Profiles>,
    clock: Clock,
    /// One change at a time, so that nothing is counted or paid for twice. It also lets the last one be undone, until Aether closes.
    last: Mutex<Last>,
}

impl StardustBook {
    pub fn new(db: Database, library: Arc<Library>, profiles: Arc<Profiles>, clock: Clock) -> Self {
        Self { db, library, profiles, clock, last: Mutex::default() }
    }

    /// Counts any new achievements. One that has been counted stays, even if its game leaves the library.
    pub fn look(&self) -> Stardust {
        let _turn = lock(&self.last);
        let unlocked = self.profiles.unlocked();
        // Which of a game's copies comes first can change, and that must not count everything again.
        let mut copies: HashMap<&str, Vec<String>> = HashMap::new();
        for one in &unlocked {
            copies.entry(&one.game_id).or_insert_with(|| self.library.copy_ids(&one.game_id));
        }
        let since = settings::read(&self.db, SINCE).as_i64().unwrap_or_else(|| {
            let now = (self.clock)();
            settings::save(&self.db, SINCE, &json!(now));
            now
        });
        let counted: HashSet<(String, String)> =
            self.db.with(|db| db.prepare("SELECT copy, achievement FROM stardust")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect()).unwrap_or_default();
        let (mut fresh, mut fresh_for) = (0, 0);
        let saved = self.db.in_one_go(|db| {
            for one in &unlocked {
                if let Some(copy) = copies[one.game_id.as_str()].iter().find(|copy| counted.contains(&((*copy).clone(), one.id.clone()))) {
                    if one.rarity.is_some() {
                        db.execute("UPDATE stardust SET amount = ?, rarity = ? WHERE copy = ? AND achievement = ? AND rarity IS NULL", params![worth(one.rarity), one.rarity, copy, one.id])?;
                    }
                    continue;
                }
                let early = one.unlocked_at.as_deref().and_then(time::parse).is_none_or(|at| at < since);
                let new = db.execute("INSERT OR IGNORE INTO stardust (copy, achievement, amount, rarity, early) VALUES (?, ?, ?, ?, ?)", params![one.game_id, one.id, worth(one.rarity), one.rarity, early])?;
                if new > 0 && (EARLY_COUNTS || !early) {
                    fresh += worth(one.rarity);
                    fresh_for += 1;
                }
            }
            Ok(())
        });
        // If they couldn't be saved they are still to come.
        if saved.is_ok() { Stardust { fresh, fresh_for, ..self.now() } } else { self.now() }
    }

    /// What Nimbus has on and has in his room.
    pub fn used(&self) -> Vec<&'static str> {
        self.now().items.iter().filter(|one| one.used).map(|one| one.id).collect()
    }

    fn now(&self) -> Stardust {
        let add_up = |query: &str| self.db.with(|db| db.query_row(query, [], |row| row.get::<_, u32>(0))).unwrap_or(0);
        let earned = add_up(if EARLY_COUNTS { "SELECT COALESCE(SUM(amount), 0) FROM stardust" } else { "SELECT COALESCE(SUM(amount), 0) FROM stardust WHERE NOT early" });
        let spent = add_up("SELECT COALESCE(SUM(price), 0) FROM nimbus_item");
        let had: Vec<(String, bool)> = self.db.with(|db| db.prepare("SELECT id, used FROM nimbus_item")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect()).unwrap_or_default();
        let items = KINDS.iter().map(|kind| {
            let mine = had.iter().find(|(id, _)| id == kind.id);
            NimbusItem { id: kind.id, place: kind.place, price: kind.price, unlocked: mine.is_some(), used: mine.is_some_and(|(_, used)| *used) }
        });
        Stardust { balance: earned.saturating_sub(spent), earned, items: items.collect(), ..Stardust::default() }
    }

    /// Spends stardust on something, and puts it to use straight away.
    pub fn unlock(&self, id: &str) -> StardustChange {
        let mut last = lock(&self.last);
        let Some(kind) = KINDS.iter().find(|kind| kind.id == id) else { return self.failed("Aether doesn’t have that. Choose something else.") };
        let now = self.now();
        if now.items.iter().any(|one| one.id == id && one.unlocked) {
            return self.failed("Nimbus already has that.");
        }
        if now.balance < kind.price {
            return self.failed(&format!("That needs {} more stardust. Unlock achievements in your games to get it.", kind.price - now.balance));
        }
        let before = now.items.iter().filter(|one| one.used && one.place == kind.place && kind.place != THING).map(|one| one.id.to_owned()).collect();
        let saved = self.db.in_one_go(|db| {
            make_room(db, kind)?;
            db.execute("INSERT INTO nimbus_item (id, price, used) VALUES (?, ?, 1)", params![kind.id, kind.price]).map(|_| ())
        });
        if saved.is_ok() {
            *last = Some((kind, before));
        }
        self.after(saved)
    }

    /// Gives the last thing back for what it cost, and brings back what it took the place of.
    pub fn undo(&self) -> StardustChange {
        let Some((kind, before)) = lock(&self.last).take() else { return self.failed("There’s nothing to undo any more.") };
        self.after(self.db.in_one_go(|db| {
            let gone = db.execute("DELETE FROM nimbus_item WHERE id = ?", [kind.id])?;
            for id in before.iter().filter(|_| gone > 0) {
                make_room(db, kind)?;
                db.execute("UPDATE nimbus_item SET used = 1 WHERE id = ?", [id])?;
            }
            Ok(())
        }))
    }

    /// Puts on or takes off something that is unlocked.
    pub fn put(&self, id: &str, on: bool) -> StardustChange {
        let _turn = lock(&self.last);
        let Some(kind) = KINDS.iter().find(|kind| kind.id == id) else { return self.failed("Aether doesn’t have that. Choose something else.") };
        if !self.now().items.iter().any(|one| one.id == id && one.unlocked) {
            return self.failed("Unlock that first.");
        }
        self.after(self.db.in_one_go(|db| {
            if on {
                make_room(db, kind)?;
            }
            db.execute("UPDATE nimbus_item SET used = ? WHERE id = ?", params![on, kind.id]).map(|_| ())
        }))
    }

    fn after(&self, saved: crate::Result<()>) -> StardustChange {
        match saved {
            Ok(()) => StardustChange { ok: true, message: String::new(), stardust: self.now() },
            Err(_) => self.failed("Aether couldn’t save that. Close Aether, open it again, then try once more."),
        }
    }

    fn failed(&self, message: &str) -> StardustChange {
        StardustChange { ok: false, message: message.into(), stardust: self.now() }
    }
}

/// Takes off whatever is where this goes.
fn make_room(db: &rusqlite::Transaction, kind: &Kind) -> rusqlite::Result<()> {
    for other in KINDS.iter().filter(|other| kind.place != THING && other.place == kind.place) {
        db.execute("UPDATE nimbus_item SET used = 0 WHERE id = ?", [other.id])?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{OwnedBy, OwnedGames};
    use crate::settings::Settings;
    use crate::shared::{Achievement, GameDetails, GameKind, StoreId};
    use crate::stores::{FoundGame, StoreAdapter, StoreScan};
    use crate::{Error, Result};

    type Unlocked = Arc<Mutex<Vec<(String, Option<&'static str>, Option<f64>)>>>;

    /// A made-up store with one game, with these achievements unlocked. There is no game if there are none.
    struct Store(Unlocked);

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            let games = if lock(&self.0).is_empty() { vec![] } else { vec![FoundGame::new("1", "Thaw", GameKind::Game)] };
            Ok(StoreScan { found: true, games, problems: vec![], ..StoreScan::default() })
        }

        fn details(&self, _: &str, _: Option<&str>) -> Option<Result<GameDetails>> {
            let one = |id: &str, at: Option<&str>, rarity, unlocked| Achievement { id: id.into(), name: id.into(), description: String::new(), hidden: false, unlocked, unlocked_at: at.map(str::to_owned), progress: None, rarity, picture: None };
            let mut all: Vec<Achievement> = lock(&self.0).iter().map(|(id, at, rarity)| one(id, *at, *rarity, true)).collect();
            all.push(one("Locked", None, Some(0.1), false));
            Some(Ok(GameDetails { achievements: Some(all), ..GameDetails::default() }))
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

    const NOW: i64 = 1_800_000_000_000;
    const BEFORE: Option<&str> = Some("2026-05-01T10:00:00.000Z");
    const AFTER: Option<&str> = Some("2027-06-01T10:00:00.000Z");

    fn book(db: &Database, unlocked: &Unlocked) -> StardustBook {
        let clock: Clock = Arc::new(|| NOW);
        let library = Arc::new(Library::new(Arc::new(vec![Arc::new(Store(Arc::clone(unlocked)))]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Err(Error::Missing))));
        let profiles = Arc::new(Profiles::new(db.clone(), Arc::new(Settings::new(db.clone())), Arc::clone(&library), &std::env::temp_dir(), Arc::clone(&clock)));
        StardustBook::new(db.clone(), library, profiles, clock)
    }

    fn with(unlocked: &[(&str, Option<&'static str>, Option<f64>)]) -> Unlocked {
        Arc::new(Mutex::new(unlocked.iter().map(|(id, at, rarity)| ((*id).to_owned(), *at, *rarity)).collect()))
    }

    /// Enough rare ones for this much.
    fn rich(amount: u32) -> Unlocked {
        Arc::new(Mutex::new((0..amount.div_ceil(80)).map(|number| (number.to_string(), AFTER, Some(1.0))).collect()))
    }

    #[test]
    fn gives_more_for_rarer_achievements() {
        assert_eq!([None, Some(90.0), Some(50.0), Some(49.9), Some(20.0), Some(19.9), Some(5.0), Some(4.9), Some(0.0)].map(worth), [10, 10, 10, 20, 20, 40, 40, 80, 80]);
    }

    #[test]
    fn counts_each_achievement_once_and_keeps_it() {
        let db = Database::in_memory().unwrap();
        let unlocked = with(&[("Snow", BEFORE, Some(60.0)), ("Ice", AFTER, Some(3.0))]);
        let first = book(&db, &unlocked).look();
        assert_eq!((first.balance, first.earned, first.fresh, first.fresh_for), (90, 90, 90, 2), "the locked one is worth nothing");
        // It becoming rarer, or Aether opening again, changes nothing.
        lock(&unlocked)[0].2 = Some(2.0);
        let again = book(&db, &unlocked).look();
        assert_eq!((again.balance, again.fresh, again.fresh_for), (90, 0, 0));
        lock(&unlocked).push(("Frost".into(), AFTER, Some(30.0)));
        let more = book(&db, &unlocked).look();
        assert_eq!((more.balance, more.fresh, more.fresh_for), (110, 20, 1));
        lock(&unlocked).clear();
        assert_eq!(book(&db, &unlocked).look().balance, 110, "the game has gone");
    }

    #[test]
    fn notes_which_came_before_it_started_counting() {
        let db = Database::in_memory().unwrap();
        book(&db, &with(&[("Old", BEFORE, None), ("New", AFTER, None), ("Undated", None, None)])).look();
        let early = |id: &str| db.with(|db| db.query_row("SELECT early FROM stardust WHERE achievement = ?", [id], |row| row.get::<_, bool>(0))).unwrap();
        assert_eq!(["Old", "New", "Undated"].map(early), [true, false, true]);
    }

    #[test]
    fn adds_the_rest_once_a_store_says_how_rare_one_is() {
        let db = Database::in_memory().unwrap();
        let unlocked = with(&[("Snow", AFTER, None)]);
        assert_eq!(book(&db, &unlocked).look().balance, 10);
        lock(&unlocked)[0].2 = Some(1.0);
        assert_eq!(book(&db, &unlocked).look().balance, 80);
        lock(&unlocked)[0].2 = Some(70.0);
        assert_eq!(book(&db, &unlocked).look().balance, 80);
    }

    #[test]
    fn unlocks_only_what_there_is_enough_for() {
        let db = Database::in_memory().unwrap();
        let book = book(&db, &rich(320));
        assert_eq!(book.look().balance, 320);
        let dear = book.unlock("crown");
        assert_eq!((dear.ok, dear.message.as_str(), dear.stardust.balance), (false, "That needs 1180 more stardust. Unlock achievements in your games to get it.", 320));
        let got = book.unlock("beanie");
        assert_eq!((got.ok, got.stardust.balance, got.stardust.earned), (true, 170, 320));
        assert!(!book.unlock("beanie").ok && !book.unlock("nothing").ok);
        assert_eq!(book.unlock("scarf").stardust.balance, 170, "not enough");
        assert_eq!(book.used(), ["beanie"]);
        assert!(!book.put("crown", true).ok && !book.put("nothing", true).ok);
    }

    #[test]
    fn wears_one_thing_in_each_place() {
        let db = Database::in_memory().unwrap();
        let book = book(&db, &rich(2000));
        book.look();
        for id in ["beanie", "cap", "scarf", "plant", "lamp"] {
            assert!(book.unlock(id).ok);
        }
        assert_eq!(book.used(), ["cap", "scarf", "plant", "lamp"]);
        assert!(book.put("beanie", true).ok && book.put("plant", false).ok);
        assert_eq!(book.used(), ["beanie", "scarf", "lamp"]);
        assert!(book.put("beanie", false).ok);
        assert_eq!(book.used(), ["scarf", "lamp"]);
    }

    #[test]
    fn undoes_the_last_one_for_what_it_cost() {
        let db = Database::in_memory().unwrap();
        let book = book(&db, &rich(800));
        book.look();
        book.unlock("beanie");
        assert_eq!(book.unlock("cap").stardust.balance, 450);
        let undone = book.undo();
        assert_eq!((undone.ok, undone.stardust.balance, book.used()), (true, 650, vec!["beanie"]));
        assert!(!book.undo().ok, "only the last one");
    }

    #[test]
    fn has_none_without_a_database() {
        let book = book(&Database::unavailable(), &rich(800));
        let none = book.look();
        assert_eq!((none.balance, none.fresh, none.items.len()), (0, 0, KINDS.len()));
        assert!(!book.unlock("beanie").ok);
    }
}
