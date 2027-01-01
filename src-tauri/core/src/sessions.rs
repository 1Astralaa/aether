//! Times each play of a game, because stores only give totals. It is all kept in Aether's own database on this PC.

use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;

use chrono::{Days, NaiveDate};

use crate::database::Database;
use crate::shared::Session;
use crate::time::{self, Clock, HOUR, MINUTE};
use crate::turns::lock;

/// A game can be without a window for a moment, such as between its launcher and the game itself. Any longer than this
/// and it has closed. If Aether itself couldn't look for this long, the PC was asleep, and that isn't playing.
const GAP: i64 = 2 * MINUTE;
/// How often to write down a game that is still open.
const WRITE_EVERY: i64 = MINUTE;
/// A shorter one isn't worth a card, such as a game that closed again because it couldn't start.
const SHORTEST: i64 = MINUTE;
/// After this long, a game that has closed is no longer news.
const STILL_NEWS: i64 = 12 * HOUR;
/// A store can write down when a game closed a little after its window has gone.
const STORE_IS_LATE: i64 = 5 * MINUTE;

pub struct Sessions {
    pub(crate) db: Database,
    pub(crate) clock: Clock,
    pub(crate) open: Mutex<HashMap<String, Open>>,
    /// The last one to close, until the owner has seen it.
    ended: Mutex<Option<Ended>>,
}

/// A session that has just ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ended {
    /// The id of the store's copy that was open.
    pub copy: String,
    pub started: i64,
    pub ended: i64,
    pub minutes: u64,
}

/// A game that is open now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenGame {
    pub id: String,
    /// The id of the store's copy that is open.
    pub copy: String,
    /// Kept with each session, so that a recap can still name the game after it has gone from the library.
    pub name: String,
    /// When it started, if Windows says.
    pub since: Option<i64>,
}

/// One that is being timed, in milliseconds.
pub(crate) struct Open {
    pub(crate) copy: String,
    name: String,
    /// The same time as `played`, split by day.
    days: BTreeMap<NaiveDate, i64>,
    started: i64,
    seen: i64,
    played: i64,
    written: i64,
    closed: bool,
}

impl Open {
    fn play(&mut self, from: i64, to: i64) {
        self.played += to - from;
        for (day, time) in time::by_day(from, to) {
            *self.days.entry(day).or_default() += time;
        }
    }
}

/// The newest one saved for a game.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Saved {
    seen: i64,
    seconds: i64,
    /// Whether Aether saw the game close. If not, nobody knows how long it really was.
    finished: bool,
}

/// How long Aether has timed one store's copy, in seconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Timed {
    pub seconds: i64,
    pub two_weeks: i64,
}

impl Sessions {
    pub fn new(db: Database, clock: Clock) -> Self {
        Self { db, clock, open: Mutex::default(), ended: Mutex::default() }
    }

    /// `running` is each game that is open now.
    pub fn look(&self, running: &[OpenGame]) {
        let now = (self.clock)();
        let mut open = lock(&self.open);
        for OpenGame { id: game, copy, name, since } in running {
            let one = open.entry(game.clone()).or_insert_with(|| {
                // A time in the future means the clock has changed.
                let started = since.filter(|since| *since <= now).unwrap_or(now);
                let mut one = Open { copy: copy.clone(), name: name.clone(), days: BTreeMap::new(), started, seen: now, played: 0, written: i64::MIN, closed: false };
                one.play(started, now);
                one
            });
            if (0..=GAP).contains(&(now - one.seen)) {
                one.play(one.seen, now);
            }
            one.seen = now;
            let reopened = std::mem::take(&mut one.closed);
            if reopened || now.saturating_sub(one.written).abs() >= WRITE_EVERY {
                one.written = now;
                self.save(game, one);
            }
        }
        open.retain(|game, one| {
            if running.iter().any(|one| one.id == *game) {
                return true;
            }
            if !one.closed {
                one.closed = true;
                self.save(game, one);
                if one.played >= SHORTEST {
                    *lock(&self.ended) = Some(Ended { copy: one.copy.clone(), started: one.started, ended: one.seen, minutes: u64::try_from(one.played / MINUTE).unwrap_or(0) });
                }
            }
            (0..=GAP).contains(&(now - one.seen))
        });
    }

    /// Whether a game is open now, going by its id.
    pub fn is_open(&self, game: &str) -> bool {
        lock(&self.open).get(game).is_some_and(|one| !one.closed)
    }

    /// The last game to close, if the owner hasn't seen it yet. None while any game is open, because a launcher can close
    /// a moment before its game opens.
    pub fn just_ended(&self) -> Option<Ended> {
        if lock(&self.open).values().any(|one| !one.closed) {
            return None;
        }
        let now = (self.clock)();
        lock(&self.ended).clone().filter(|one| now - one.ended <= STILL_NEWS)
    }

    /// Forgets it, unless another game has closed since.
    pub fn ended_seen(&self, ended: i64) {
        lock(&self.ended).take_if(|one| one.ended == ended);
    }

    /// If this doesn't work, the game only shows its total time.
    fn save(&self, game: &str, one: &Open) {
        const SAVE: &str = "INSERT INTO session (game, started, seen, seconds, finished, copy, name) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (game, started) DO UPDATE SET seen = excluded.seen, seconds = excluded.seconds, finished = excluded.finished, copy = excluded.copy, name = excluded.name";
        let _ = self.db.in_one_go(|db| {
            db.execute(SAVE, (game, one.started, one.seen, one.played / 1000, one.closed, &one.copy, &one.name))?;
            db.execute("DELETE FROM session_day WHERE game = ? AND started = ?", (game, one.started))?;
            for (day, time) in &one.days {
                db.execute("INSERT INTO session_day (game, started, day, seconds) VALUES (?, ?, ?, ?)", (game, one.started, day.to_string(), time / 1000))?;
            }
            Ok(())
        });
    }

    /// The seconds Aether has timed for each store's copy, in all and since `first`.
    pub fn timed(&self, first: NaiveDate) -> HashMap<String, Timed> {
        const TIMED: &str = "SELECT coalesce(copy, session.game), SUM(session_day.seconds), SUM(CASE WHEN day >= ? THEN session_day.seconds ELSE 0 END)
            FROM session_day JOIN session ON session.game = session_day.game AND session.started = session_day.started GROUP BY 1";
        let timed = self.db.with(|db| db.prepare(TIMED)?.query_map([first.to_string()], |row| Ok((row.get(0)?, Timed { seconds: row.get(1)?, two_weeks: row.get(2)? })))?.collect());
        timed.unwrap_or_default()
    }

    /// The first of the last 14 days.
    pub fn two_weeks_ago(&self) -> NaiveDate {
        time::local_day((self.clock)()) - Days::new(13)
    }

    /// The newest one for each store's copy, or for the game if the copy wasn't noted. Going by copy keeps it right when cards
    /// are joined or separated later.
    pub fn newest(&self) -> HashMap<String, Saved> {
        // SQLite takes the other columns from the row with the largest `seen`.
        const NEWEST: &str = "SELECT coalesce(copy, game), MAX(seen), seconds, finished FROM session GROUP BY 1";
        let saved = self.db.with(|db| {
            let mut found = db.prepare(NEWEST)?;
            found.query_map([], |row| Ok((row.get(0)?, Saved { seen: row.get(1)?, seconds: row.get(2)?, finished: row.get(3)? })))?.collect()
        });
        saved.unwrap_or_default()
    }
}

impl Saved {
    pub fn seen(&self) -> i64 {
        self.seen
    }

    /// When the game was last played, and that session if Aether timed all of it. `store` is when the store says, which
    /// is later if it was played while Aether was closed.
    pub fn with_store(&self, store: Option<String>) -> (Option<String>, Option<Session>) {
        let missed = store.as_deref().and_then(time::parse).is_some_and(|store| store > self.seen + STORE_IS_LATE);
        let ended = time::iso(self.seen);
        let session = ended.clone().filter(|_| self.finished && !missed).map(|ended| Session { ended, minutes: u64::try_from(self.seconds).unwrap_or(0) / 60 });
        (store.max(ended), session)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicI64, Ordering::SeqCst};

    use super::*;

    const NOON: i64 = 1_800_000_000_000;
    const EVERY: i64 = 3_000;

    fn game(since: Option<i64>) -> OpenGame {
        OpenGame { id: "a".into(), copy: "steam:1".into(), name: "Game A".into(), since }
    }

    struct Pc {
        db: Database,
        now: Arc<AtomicI64>,
        sessions: Sessions,
    }

    impl Pc {
        fn new() -> Self {
            let (db, now) = (Database::in_memory().unwrap(), Arc::new(AtomicI64::new(NOON)));
            let sessions = Self::start(&db, &now);
            Self { db, now, sessions }
        }

        fn start(db: &Database, now: &Arc<AtomicI64>) -> Sessions {
            let now = Arc::clone(now);
            Sessions::new(db.clone(), Arc::new(move || now.load(SeqCst)))
        }

        fn restart_aether(&mut self) {
            self.sessions = Self::start(&self.db, &self.now);
        }

        fn wait(&self, time: i64) {
            self.now.fetch_add(time, SeqCst);
        }

        fn look(&self, since: Option<i64>) {
            self.sessions.look(&[game(since)]);
        }

        /// Looks as often as Aether does.
        fn play(&self, since: Option<i64>, time: i64) {
            self.look(since);
            for _ in 0..time / EVERY {
                self.wait(EVERY);
                self.look(since);
            }
        }

        fn close(&self) {
            self.wait(EVERY);
            self.sessions.look(&[]);
        }

        /// The minutes of the last session, if it's known, going by this record from the store.
        fn minutes(&self, store: Option<i64>) -> Option<u64> {
            self.sessions.newest().get("steam:1")?.with_store(store.and_then(time::iso)).1.map(|session| session.minutes)
        }
    }

    #[test]
    fn times_a_game_from_when_it_started_and_only_once_it_has_closed() {
        let pc = Pc::new();
        // It had been open for ten minutes when Aether opened.
        pc.play(Some(NOON - 10 * MINUTE), 20 * MINUTE);
        assert_eq!(pc.minutes(None), None, "it's still open");
        pc.close();
        assert_eq!(pc.minutes(None), Some(30));
        let ended = time::iso(NOON + 20 * MINUTE);
        assert_eq!(pc.sessions.newest()["steam:1"].with_store(None).0, ended, "a store with no record");
    }

    #[test]
    fn carries_on_after_a_moment_without_a_window() {
        let pc = Pc::new();
        pc.play(Some(NOON), 5 * MINUTE);
        pc.close();
        pc.wait(MINUTE);
        // The game itself started after its launcher.
        pc.play(Some(NOON + 5 * MINUTE), 10 * MINUTE);
        assert_eq!(pc.minutes(None), None);
        pc.close();
        assert_eq!(pc.minutes(None), Some(16));
    }

    #[test]
    fn starts_again_when_a_game_is_opened_later() {
        let pc = Pc::new();
        pc.play(None, 30 * MINUTE);
        pc.close();
        pc.wait(HOUR);
        pc.sessions.look(&[]);
        pc.play(None, 7 * MINUTE);
        pc.close();
        assert_eq!(pc.minutes(None), Some(7));
    }

    #[test]
    fn leaves_out_time_asleep() {
        let pc = Pc::new();
        pc.play(Some(NOON), 10 * MINUTE);
        pc.wait(8 * HOUR);
        pc.play(Some(NOON), 5 * MINUTE);
        pc.close();
        assert_eq!(pc.minutes(None), Some(15));
    }

    #[test]
    fn says_which_game_has_just_ended_until_it_has_been_seen() {
        let pc = Pc::new();
        pc.play(Some(NOON - 10 * MINUTE), 20 * MINUTE);
        assert_eq!(pc.sessions.just_ended(), None, "it's still open");
        pc.close();
        let ended = Ended { copy: "steam:1".into(), started: NOON - 10 * MINUTE, ended: NOON + 20 * MINUTE, minutes: 30 };
        assert_eq!(pc.sessions.just_ended(), Some(ended.clone()));
        pc.sessions.ended_seen(ended.ended - 1);
        assert_eq!(pc.sessions.just_ended(), Some(ended.clone()), "that was an older one");
        pc.sessions.ended_seen(ended.ended);
        assert_eq!(pc.sessions.just_ended(), None);
    }

    #[test]
    fn waits_for_the_game_when_only_its_launcher_has_closed() {
        let pc = Pc::new();
        pc.play(Some(NOON), 5 * MINUTE);
        pc.close();
        assert_eq!(pc.sessions.just_ended().map(|one| one.minutes), Some(5));
        pc.play(None, 10 * MINUTE);
        assert_eq!(pc.sessions.just_ended(), None);
        pc.close();
        assert_eq!(pc.sessions.just_ended().map(|one| one.minutes), Some(15));
    }

    #[test]
    fn leaves_out_a_game_that_closed_at_once_or_long_ago() {
        let pc = Pc::new();
        pc.play(None, 30_000);
        pc.close();
        assert_eq!(pc.sessions.just_ended(), None);
        pc.wait(HOUR);
        pc.sessions.look(&[]);
        pc.play(None, 5 * MINUTE);
        pc.close();
        pc.wait(11 * HOUR);
        assert!(pc.sessions.just_ended().is_some());
        pc.wait(HOUR);
        assert_eq!(pc.sessions.just_ended(), None);
    }

    #[test]
    fn splits_a_session_at_midnight() {
        let pc = Pc::new();
        let midnight = time::day_start(time::local_day(NOON) + chrono::Days::new(1));
        pc.now.store(midnight - 20 * MINUTE, SeqCst);
        // It had been open for ten minutes when Aether opened.
        pc.play(Some(midnight - 30 * MINUTE), 60 * MINUTE);
        pc.close();
        let days: Vec<(String, i64)> = pc.db.with(|db| db.prepare("SELECT day, seconds / 60 FROM session_day ORDER BY day")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect()).unwrap();
        assert_eq!(days, [(time::local_day(midnight - 1).to_string(), 30), (time::local_day(midnight).to_string(), 40)]);
    }

    #[test]
    fn says_nothing_about_one_that_ended_while_aether_was_closed() {
        let mut pc = Pc::new();
        pc.play(Some(NOON), 10 * MINUTE);
        pc.restart_aether();
        pc.wait(HOUR);
        pc.sessions.look(&[]);
        assert_eq!(pc.minutes(None), None);
    }

    #[test]
    fn carries_on_if_aether_is_opened_again_during_a_game() {
        let mut pc = Pc::new();
        pc.play(Some(NOON), 10 * MINUTE);
        pc.restart_aether();
        pc.wait(10 * MINUTE);
        pc.play(Some(NOON), 10 * MINUTE);
        pc.close();
        assert_eq!(pc.minutes(None), Some(30));
    }

    #[test]
    fn goes_by_the_store_if_it_was_played_again_since() {
        let pc = Pc::new();
        pc.play(Some(NOON), 10 * MINUTE);
        pc.close();
        let ended = NOON + 10 * MINUTE;
        assert_eq!(pc.minutes(Some(ended + MINUTE)), Some(10), "the store wrote it down a little later");
        assert_eq!(pc.minutes(Some(NOON)), Some(10), "the store wrote down when it started");
        assert_eq!(pc.minutes(Some(ended + HOUR)), None);
        assert_eq!(pc.sessions.newest()["steam:1"].with_store(time::iso(ended + HOUR)).0, time::iso(ended + HOUR));
    }

    #[test]
    fn copes_with_a_clock_that_changes_and_no_database() {
        let pc = Pc::new();
        pc.look(Some(NOON + HOUR));
        pc.wait(-HOUR);
        pc.look(Some(NOON + HOUR));
        pc.close();
        assert_eq!(pc.minutes(None), Some(0));
        let broken = Sessions::new(Database::unavailable(), Arc::new(|| NOON));
        broken.look(&[game(None)]);
        assert_eq!(broken.newest(), HashMap::new());
    }
}
