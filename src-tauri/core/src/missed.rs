//! Finds time a store counted while Aether was closed, by comparing the store's totals with what Aether timed. A store
//! gives no days, so all that is known is when it was between.

use std::collections::{BTreeMap, HashMap, HashSet};

use crate::sessions::Sessions;
use crate::time::MINUTE;
use crate::turns::lock;

/// A store counts a little more than Aether, such as while a game is starting. Any less than this is only that.
const LEAST: i64 = 5;

/// What a store says about one copy of a game now.
pub struct StoreTotal {
    pub copy: String,
    pub name: String,
    /// Each account's minutes. A new account brings all its old time with it, so each is only compared with itself.
    pub minutes: BTreeMap<String, u64>,
    pub last_played: Option<i64>,
}

struct Before {
    minutes: BTreeMap<String, u64>,
    /// How many seconds Aether had timed when these minutes last changed.
    timed: i64,
    at: i64,
}

impl Sessions {
    /// If this doesn't work, recaps only have what Aether timed.
    pub fn compare(&self, totals: &[StoreTotal]) {
        let now = (self.clock)();
        // A store only adds the time once the game has closed.
        let open: HashSet<String> = lock(&self.open).values().map(|one| one.copy.clone()).collect();
        let _ = self.db.in_one_go(|db| {
            let before: HashMap<String, Before> = db
                .prepare("SELECT copy, minutes, timed, at FROM store_total")?
                .query_map([], |row| Ok((row.get(0)?, Before { minutes: serde_json::from_str(&row.get::<_, String>(1)?).unwrap_or_default(), timed: row.get(2)?, at: row.get(3)? })))?
                .collect::<rusqlite::Result<_>>()?;
            let timed: HashMap<String, i64> = db.prepare("SELECT COALESCE(copy, game), SUM(seconds) FROM session GROUP BY 1")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            let mut save = db.prepare("INSERT INTO store_total (copy, minutes, timed, at) VALUES (?, ?, ?, ?) ON CONFLICT (copy) DO UPDATE SET minutes = excluded.minutes, timed = excluded.timed, at = excluded.at")?;
            for total in totals.iter().filter(|total| !open.contains(&total.copy)) {
                let mut timed = timed.get(&total.copy).copied().unwrap_or(0);
                if let Some(before) = before.get(&total.copy) {
                    if before.minutes == total.minutes {
                        // The store may not have added the last session yet, so that still has to be taken off.
                        timed = before.timed;
                    } else if let Some((until, minutes)) = missed(before, total, timed, now) {
                        db.execute("INSERT OR REPLACE INTO missed (copy, name, since, until, minutes) VALUES (?, ?, ?, ?, ?)", (&total.copy, &total.name, before.at, until, minutes))?;
                    }
                }
                save.execute((&total.copy, serde_json::to_string(&total.minutes).unwrap_or_default(), timed, now))?;
            }
            Ok(())
        });
    }
}

/// How many minutes Aether missed, and when they had ended by.
fn missed(before: &Before, total: &StoreTotal, timed: i64, now: i64) -> Option<(i64, i64)> {
    // Anything played before the last look isn't new. The store has only just told Aether about it.
    let until = total.last_played.filter(|last| (before.at + 1..=now).contains(last))?;
    let more: u64 = total.minutes.iter().filter_map(|(account, minutes)| Some(minutes.saturating_sub(*before.minutes.get(account)?))).sum();
    let minutes = i64::try_from(more).ok()? - (timed - before.timed) / 60;
    // Nobody can have played for longer than the time that has passed.
    (minutes >= LEAST).then_some((until, minutes.min((now - before.at) / MINUTE)))
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicI64, Ordering::SeqCst};

    use super::*;
    use crate::database::Database;
    use crate::sessions::OpenGame;
    use crate::time::HOUR;

    const NOON: i64 = 1_800_000_000_000;

    struct Pc {
        db: Database,
        now: Arc<AtomicI64>,
        sessions: Sessions,
    }

    impl Pc {
        fn new() -> Self {
            let (db, now) = (Database::in_memory().unwrap(), Arc::new(AtomicI64::new(NOON)));
            let clock = Arc::clone(&now);
            Self { sessions: Sessions::new(db.clone(), Arc::new(move || clock.load(SeqCst))), db, now }
        }

        fn wait(&self, time: i64) -> i64 {
            self.now.fetch_add(time, SeqCst) + time
        }

        fn says(&self, minutes: &[(&str, u64)], last_played: i64) {
            let minutes = minutes.iter().map(|(account, minutes)| ((*account).to_owned(), *minutes)).collect();
            self.sessions.compare(&[StoreTotal { copy: "steam:1".into(), name: "Game".into(), minutes, last_played: Some(last_played) }]);
        }

        fn play(&self, minutes: i64) -> i64 {
            for _ in 0..=minutes {
                self.sessions.look(&[OpenGame { id: "steam:1".into(), copy: "steam:1".into(), name: "Game".into(), since: None }]);
                self.wait(MINUTE);
            }
            self.sessions.look(&[]);
            self.now.load(SeqCst)
        }

        fn missed(&self) -> Vec<(i64, i64, i64)> {
            self.db.with(|db| db.prepare("SELECT since, until, minutes FROM missed ORDER BY since")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect()).unwrap()
        }
    }

    #[test]
    fn finds_time_played_while_aether_was_closed() {
        let pc = Pc::new();
        pc.says(&[("a", 600)], NOON - HOUR);
        assert_eq!(pc.missed(), [], "old time isn't new");
        let played = pc.wait(3 * HOUR) - HOUR;
        pc.says(&[("a", 680)], played);
        pc.says(&[("a", 680)], played);
        assert_eq!(pc.missed(), [(NOON, played, 80)]);
    }

    #[test]
    fn leaves_out_what_aether_timed() {
        let pc = Pc::new();
        pc.says(&[("a", 600)], NOON - HOUR);
        let ended = pc.play(30);
        // The store is slow to write it down, then counts a little more.
        pc.says(&[("a", 600)], NOON - HOUR);
        pc.wait(10 * MINUTE);
        pc.sessions.look(&[]);
        pc.says(&[("a", 600)], NOON - HOUR);
        pc.wait(MINUTE);
        pc.says(&[("a", 632)], ended);
        assert_eq!(pc.missed(), []);
        // Aether was closed for the end of this one.
        let since = pc.now.load(SeqCst);
        pc.play(20);
        let ended = pc.wait(HOUR);
        pc.sessions.look(&[]);
        pc.says(&[("a", 632 + 80)], ended);
        assert_eq!(pc.missed(), [(since, ended, 60)]);
    }

    #[test]
    fn waits_until_the_game_has_closed() {
        let pc = Pc::new();
        pc.says(&[("a", 600)], NOON - HOUR);
        pc.wait(HOUR);
        pc.sessions.look(&[OpenGame { id: "steam:1".into(), copy: "steam:1".into(), name: "Game".into(), since: None }]);
        pc.says(&[("a", 650)], NOON + HOUR);
        assert_eq!(pc.missed(), []);
    }

    #[test]
    fn a_newly_connected_account_brings_no_new_time() {
        let pc = Pc::new();
        pc.says(&[("a", 600)], NOON - HOUR);
        let played = pc.wait(3 * HOUR);
        pc.says(&[("a", 600), ("b", 9000)], played);
        assert_eq!(pc.missed(), []);
        let since = played;
        let played = pc.wait(3 * HOUR);
        pc.says(&[("a", 610), ("b", 9020)], played);
        assert_eq!(pc.missed(), [(since, played, 30)]);
    }

    #[test]
    fn leaves_out_time_that_makes_no_sense() {
        let pc = Pc::new();
        pc.says(&[("a", 600)], NOON - HOUR);
        pc.wait(HOUR);
        pc.says(&[("a", 900)], NOON - HOUR);
        assert_eq!(pc.missed(), [], "it was played before the last look");
        let (since, played) = (NOON + HOUR, pc.wait(HOUR));
        pc.says(&[("a", 2000)], played);
        assert_eq!(pc.missed(), [(since, played, 60)], "only an hour has passed");
        pc.wait(HOUR);
        pc.says(&[("a", 10)], NOON + 3 * HOUR);
        assert_eq!(pc.missed().len(), 1);
    }
}
