//! Badges the owner earns for playing. They are only in Aether, and no store knows about them. It never connects.

use std::collections::{BTreeMap, HashSet};
use std::sync::{Arc, Mutex};

use serde_json::json;

use crate::database::Database;
use crate::library::Library;
use crate::profile::Profiles;
use crate::recaps::{Habits, RecapBook};
use crate::settings;
use crate::shared::{Badge, Badges, GameKind, LibraryGame, StoreId};
use crate::time::{self, Clock};
use crate::turns::lock;

/// When each badge was earned, by its id.
const SAVED: &str = "badges";

/// What the badges go by.
#[derive(Debug, Clone, Copy, Default)]
struct Record {
    habits: Habits,
    /// Games played at all.
    tried: u64,
    /// Across every game, and in the one played most.
    hours: u64,
    most_hours: u64,
    unlocked: u64,
    finished: u64,
    /// Stores with a game in the library.
    stores: u64,
}

struct Kind {
    id: &'static str,
    goal: u64,
    done: fn(&Record) -> u64,
}

const fn badge(id: &'static str, goal: u64, done: fn(&Record) -> u64) -> Kind {
    Kind { id, goal, done }
}

/// In the order they show. Their names and pictures are in `src/renderer/lib/badges.ts`. Never use an id again for something else.
const KINDS: [Kind; 17] = [
    badge("days-3", 3, |record| record.habits.days_in_a_row),
    badge("days-7", 7, |record| record.habits.days_in_a_row),
    badge("days-30", 30, |record| record.habits.days_in_a_row),
    badge("games-10", 10, |record| record.tried),
    badge("games-25", 25, |record| record.tried),
    badge("games-50", 50, |record| record.tried),
    badge("hours-100", 100, |record| record.hours),
    badge("hours-500", 500, |record| record.hours),
    badge("hours-1000", 1000, |record| record.hours),
    badge("one-game-100", 100, |record| record.most_hours),
    badge("unlocked-50", 50, |record| record.unlocked),
    badge("unlocked-250", 250, |record| record.unlocked),
    badge("finished-1", 1, |record| record.finished),
    badge("finished-5", 5, |record| record.finished),
    badge("stores-3", 3, |record| record.stores),
    // In minutes.
    badge("early", 60, |record| record.habits.before_eight),
    badge("late", 60, |record| record.habits.after_midnight),
];

pub struct BadgeBook {
    db: Database,
    library: Arc<Library>,
    recaps: Arc<RecapBook>,
    profiles: Arc<Profiles>,
    clock: Clock,
    /// One look at a time, so that no badge is new twice.
    looking: Mutex<()>,
}

impl BadgeBook {
    pub fn new(db: Database, library: Arc<Library>, recaps: Arc<RecapBook>, profiles: Arc<Profiles>, clock: Clock) -> Self {
        Self { db, library, recaps, profiles, clock, looking: Mutex::default() }
    }

    /// Every badge, writing down any that have been earned since the last look. An earned one is kept, even if its games leave the library.
    pub fn look(&self) -> Badges {
        let _turn = lock(&self.looking);
        let record = self.record();
        let mut earned: BTreeMap<String, String> = serde_json::from_value(settings::read(&self.db, SAVED)).unwrap_or_default();
        let mut fresh: Vec<&'static str> = KINDS.iter().filter(|kind| (kind.done)(&record) >= kind.goal && !earned.contains_key(kind.id)).map(|kind| kind.id).collect();
        if !fresh.is_empty() {
            let now = time::stamp(&self.clock);
            earned.extend(fresh.iter().map(|id| ((*id).to_owned(), now.clone())));
            if !settings::save(&self.db, SAVED, &json!(earned)) {
                // Otherwise they would be new again on every look.
                fresh.clear();
            }
        }
        let all = KINDS.iter().map(|kind| {
            let earned = earned.get(kind.id).cloned();
            Badge { id: kind.id, done: if earned.is_some() { kind.goal } else { (kind.done)(&record).min(kind.goal) }, goal: kind.goal, earned }
        });
        Badges { all: all.collect(), fresh }
    }

    fn record(&self) -> Record {
        let games: Vec<LibraryGame> = self.library.get().games.into_iter().filter(|game| game.kind == GameKind::Game).collect();
        let minutes = || games.iter().filter_map(|game| game.minutes_played);
        let achievements = self.profiles.achievements();
        let stores: HashSet<StoreId> = games.iter().flat_map(|game| game.stores.iter().copied()).filter(|store| *store != StoreId::Own).collect();
        let count = |number: usize| u64::try_from(number).unwrap_or(0);
        Record {
            habits: self.recaps.habits(),
            tried: count(games.iter().filter(|game| game.minutes_played.is_some_and(|minutes| minutes > 0) || game.last_played.is_some()).count()),
            hours: minutes().sum::<u64>() / 60,
            most_hours: minutes().max().unwrap_or(0) / 60,
            unlocked: count(achievements.unlocked),
            finished: count(achievements.trophies.len()),
            stores: count(stores.len()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{OwnedBy, OwnedGames};
    use crate::settings::Settings;
    use crate::shared::{Achievement, GameDetails};
    use crate::stores::{FoundGame, StoreAdapter, StoreScan};
    use crate::time::{DAY, HOUR};
    use crate::{Error, Result};

    /// A made-up store with this many games, each played for 9 hours. The first has one achievement, which is unlocked.
    struct Store(Arc<Mutex<u64>>);

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            let mut games: Vec<FoundGame> = (0..*lock(&self.0)).map(|number| FoundGame { minutes_played: Some(540), ..FoundGame::new(number.to_string(), format!("Game {number}"), GameKind::Game) }).collect();
            games.push(FoundGame::new("new", "Not played", GameKind::Game));
            games.push(FoundGame { minutes_played: Some(99_999), ..FoundGame::new("app", "Paint", GameKind::App) });
            Ok(StoreScan { found: true, games, problems: vec![], ..StoreScan::default() })
        }

        fn details(&self, store_id: &str, _: Option<&str>) -> Option<Result<GameDetails>> {
            let one = Achievement { id: "a".into(), name: "A".into(), description: String::new(), hidden: false, unlocked: true, unlocked_at: None, progress: None, rarity: None, picture: None };
            Some(Ok(GameDetails { achievements: Some(if store_id == "0" { vec![one] } else { vec![] }), ..GameDetails::default() }))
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

    const NOON: i64 = 1_800_000_000_000;

    fn book(db: &Database, games: &Arc<Mutex<u64>>) -> BadgeBook {
        let clock: Clock = Arc::new(|| NOON);
        let library = Arc::new(Library::new(Arc::new(vec![Arc::new(Store(Arc::clone(games)))]), Arc::new(Nobody), Arc::new(|_| Ok(())), Box::new(|_| Err(Error::Missing))));
        let recaps = Arc::new(RecapBook::new(db.clone(), Arc::clone(&library), Arc::clone(&clock)));
        let folder = std::env::temp_dir();
        let profiles = Arc::new(Profiles::new(db.clone(), Arc::new(Settings::new(db.clone())), Arc::clone(&library), &folder, Arc::clone(&clock)));
        BadgeBook::new(db.clone(), library, recaps, profiles, clock)
    }

    fn play(db: &Database, days_ago: i64) {
        let started = NOON - days_ago * DAY;
        db.in_one_go(|db| {
            db.execute("INSERT INTO session (game, started, seen, seconds, finished) VALUES ('steam:0', ?, ?, 3600, 1)", (started, started + HOUR))?;
            db.execute("INSERT INTO session_day VALUES ('steam:0', ?, ?, 3600)", (started, time::local_day(started).to_string())).map(drop)
        })
        .unwrap();
    }

    fn how_far(badges: &Badges, id: &str) -> (u64, bool) {
        let badge = badges.all.iter().find(|badge| badge.id == id).unwrap();
        (badge.done, badge.earned.is_some())
    }

    #[test]
    fn gives_each_badge_once_and_keeps_it() {
        let (db, games) = (Database::in_memory().unwrap(), Arc::new(Mutex::new(9)));
        let first = book(&db, &games).look();
        assert_eq!(first.fresh, ["finished-1"]);
        assert_eq!([how_far(&first, "games-10"), how_far(&first, "hours-100"), how_far(&first, "days-3")], [(9, false), (81, false), (0, false)], "apps and games never played don't count");
        *lock(&games) = 12;
        (1..=3).for_each(|ago| play(&db, ago));
        let second = book(&db, &games);
        assert_eq!(second.look().fresh, ["days-3", "games-10", "hours-100"]);
        assert!(second.look().fresh.is_empty(), "they are only new once");
        *lock(&games) = 2;
        let later = book(&db, &games).look();
        assert_eq!((later.fresh.len(), how_far(&later, "games-10"), how_far(&later, "games-25")), (0, (10, true), (2, false)));
        assert_eq!(later.all.iter().find(|badge| badge.id == "days-3").unwrap().earned, time::iso(NOON));
    }

    #[test]
    fn says_nothing_is_new_if_it_cant_be_written_down() {
        let badges = book(&Database::unavailable(), &Arc::new(Mutex::new(30))).look();
        assert_eq!((badges.fresh.len(), how_far(&badges, "games-25")), (0, (25, true)));
    }

    #[test]
    fn never_uses_an_id_twice() {
        assert_eq!(KINDS.iter().map(|kind| kind.id).collect::<HashSet<_>>().len(), KINDS.len());
    }
}
