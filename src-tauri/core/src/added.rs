//! Notices games that are new to the library, because stores don't say when the owner got one. It is only kept here.

use std::collections::{BTreeSet, HashMap, HashSet};

use crate::database::Database;
use crate::shared::StoreId;
use crate::time::{Clock, DAY};

/// A game last played longer ago than this isn't new, even if Aether has only just seen it.
const PLAYED_BEFORE: i64 = 30 * DAY;

/// A store's copy of a game that a scan has found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Arrival {
    pub copy: String,
    pub store: StoreId,
    /// The connected accounts that have it.
    pub owners: Vec<String>,
    pub installed: bool,
    /// In milliseconds since 1970.
    pub last_played: Option<i64>,
}

impl Arrival {
    /// Every place Aether knows it from.
    fn sources(&self) -> Vec<String> {
        let mut sources: Vec<String> = self.owners.iter().map(|account| format!("{} account {account}", self.store.id())).collect();
        if self.installed {
            sources.push(here(self.store));
        }
        if sources.is_empty() {
            sources.push(format!("{} list", self.store.id()));
        }
        sources
    }
}

/// What a store has installed on this PC.
fn here(store: StoreId) -> String {
    format!("{} here", store.id())
}

pub struct Added {
    db: Database,
    clock: Clock,
}

impl Added {
    pub fn new(db: Database, clock: Clock) -> Self {
        Self { db, clock }
    }

    /// When each new copy was first noticed, in milliseconds since 1970. Leaves out the ones the owner already had: everything
    /// in the first look at an account, a store's list or this PC. `steady` are the stores that were read without trouble, so
    /// that a game they don't have yet will be new. If this doesn't work, nothing counts as new.
    pub fn look(&self, all: &[Arrival], steady: &[StoreId]) -> HashMap<String, i64> {
        let now = (self.clock)();
        let read = self.db.with(|db| {
            let copies: HashMap<String, Option<i64>> = db.prepare("SELECT copy, added FROM seen_copy")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            let sources: HashSet<String> = db.prepare("SELECT source FROM seen_source")?.query_map([], |row| row.get(0))?.collect::<rusqlite::Result<_>>()?;
            Ok((copies, sources))
        });
        let Ok((mut copies, known)) = read else { return HashMap::new() };
        let mut sources: BTreeSet<String> = steady.iter().map(|store| here(*store)).collect();
        let mut first_seen = Vec::new();
        for one in all {
            let from = one.sources();
            if !copies.contains_key(&one.copy) {
                let new = from.iter().all(|source| known.contains(source)) && one.last_played.is_none_or(|played| played > now - PLAYED_BEFORE);
                copies.insert(one.copy.clone(), new.then_some(now));
                first_seen.push((one.copy.clone(), new.then_some(now)));
            }
            sources.extend(from);
        }
        // An account that is connected again later could have years of games by then, so it starts again.
        let gone: Vec<&String> = known.iter().filter(|source| source.contains(" account ") && !sources.contains(*source)).collect();
        let found: Vec<&String> = sources.iter().filter(|source| !known.contains(*source)).collect();
        if !(first_seen.is_empty() && gone.is_empty() && found.is_empty()) {
            let saved = self.db.in_one_go(|db| {
                for (copy, added) in &first_seen {
                    db.execute("INSERT OR IGNORE INTO seen_copy (copy, added) VALUES (?, ?)", (copy, added))?;
                }
                for source in gone {
                    db.execute("DELETE FROM seen_source WHERE source = ?", [source])?;
                }
                for source in found {
                    db.execute("INSERT OR IGNORE INTO seen_source (source) VALUES (?)", [source])?;
                }
                Ok(())
            });
            if saved.is_err() {
                return HashMap::new();
            }
        }
        copies.into_iter().filter_map(|(copy, added)| Some((copy, added?))).collect()
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicI64, Ordering::SeqCst};

    use super::*;

    const START: i64 = 1_800_000_000_000;

    struct Pc {
        now: Arc<AtomicI64>,
        added: Added,
    }

    impl Pc {
        fn new() -> Self {
            let now = Arc::new(AtomicI64::new(START));
            let clock = Arc::clone(&now);
            Self { added: Added::new(Database::in_memory().unwrap(), Arc::new(move || clock.load(SeqCst))), now }
        }

        /// What is new after another hour.
        fn look(&self, all: &[Arrival], steady: &[StoreId]) -> Vec<String> {
            self.now.fetch_add(3_600_000, SeqCst);
            let mut new: Vec<String> = self.added.look(all, steady).into_keys().collect();
            new.sort();
            new
        }
    }

    fn owned(id: &str, accounts: &[&str]) -> Arrival {
        Arrival { copy: format!("steam:{id}"), store: StoreId::Steam, owners: accounts.iter().map(|id| (*id).to_owned()).collect(), installed: false, last_played: None }
    }

    fn installed(store: StoreId, id: &str) -> Arrival {
        Arrival { copy: format!("{}:{id}", store.id()), store, owners: vec![], installed: true, last_played: None }
    }

    #[test]
    fn notices_a_game_bought_after_the_first_look() {
        let pc = Pc::new();
        let had = owned("1", &["me"]);
        assert!(pc.look(std::slice::from_ref(&had), &[StoreId::Steam]).is_empty());
        let both = [had.clone(), owned("2", &["me"])];
        assert_eq!(pc.look(&both, &[StoreId::Steam]), ["steam:2"]);
        assert_eq!(pc.added.look(&both, &[StoreId::Steam])["steam:2"], START + 2 * 3_600_000, "the time it was noticed stays");
        // Installing one the owner already had.
        assert_eq!(pc.look(&[Arrival { installed: true, ..had }, both[1].clone()], &[StoreId::Steam]), ["steam:2"]);
    }

    #[test]
    fn never_calls_a_whole_account_new() {
        let pc = Pc::new();
        pc.look(&[owned("1", &["me"])], &[StoreId::Steam]);
        assert!(pc.look(&[owned("1", &["me"]), owned("2", &["other"])], &[StoreId::Steam]).is_empty());
        assert_eq!(pc.look(&[owned("1", &["me"]), owned("2", &["other"]), owned("3", &["other"])], &[StoreId::Steam]), ["steam:3"]);
        // Disconnected for a while, then back with more.
        pc.look(&[owned("1", &["me"])], &[StoreId::Steam]);
        assert_eq!(pc.look(&[owned("1", &["me"]), owned("4", &["other"])], &[StoreId::Steam]), ["steam:3"]);
    }

    #[test]
    fn notices_the_first_game_in_a_store_that_had_none() {
        let pc = Pc::new();
        assert!(pc.look(&[], &[StoreId::Gog, StoreId::Own]).is_empty());
        assert_eq!(pc.look(&[installed(StoreId::Gog, "1"), installed(StoreId::Own, "1"), installed(StoreId::Xbox, "1")], &[StoreId::Gog, StoreId::Xbox]), ["gog:1", "own:1"], "Xbox couldn’t be read the first time");
    }

    #[test]
    fn leaves_out_an_old_favourite_that_is_only_new_to_this_pc() {
        let pc = Pc::new();
        pc.look(&[], &[StoreId::Steam]);
        let played = |id: &str, days: i64| Arrival { last_played: Some(START - days * DAY), ..installed(StoreId::Steam, id) };
        assert_eq!(pc.look(&[played("old", 400), played("new", 1)], &[StoreId::Steam]), ["steam:new"]);
    }

    #[test]
    fn calls_nothing_new_without_a_database() {
        let added = Added::new(Database::unavailable(), Arc::new(|| START));
        assert!(added.look(&[owned("1", &["me"])], &[]).is_empty());
    }
}
