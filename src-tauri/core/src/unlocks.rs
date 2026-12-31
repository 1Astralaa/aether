//! Notices achievements as they unlock, from the files stores keep on this PC. It never goes online.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use crate::library::{Adapters, Library, OwnedGames, achievement_picture};
use crate::shared::{Achievement, Popup, StoreId};
use crate::stores::{AchievementRecord, StoreAdapter};
use crate::time::{self, Clock, MINUTE};
use crate::turns::lock;

/// Anything older isn't news. Stores also rewrite these files with old achievements, such as after signing in.
const RECENT: i64 = 10 * MINUTE;
/// A game can unlock dozens at once, when it catches up with an old save. Any more than this become one line.
const MOST_AT_ONCE: usize = 3;

pub struct Unlocks {
    adapters: Adapters,
    library: Arc<Library>,
    accounts: Arc<dyn OwnedGames>,
    clock: Clock,
    seen: Mutex<Seen>,
}

#[derive(Default)]
struct Seen {
    started: bool,
    /// When each record last changed.
    records: HashMap<PathBuf, i64>,
    /// Recent achievements already dealt with, by record and id.
    unlocked: HashSet<(PathBuf, String)>,
}

impl Unlocks {
    pub fn new(adapters: Adapters, library: Arc<Library>, accounts: Arc<dyn OwnedGames>, clock: Clock) -> Self {
        Self { adapters, library, accounts, clock, seen: Mutex::default() }
    }

    /// What to show for everything unlocked since the last look. The first look only learns what is already there.
    pub fn look(&self) -> Vec<Popup> {
        let mut seen = lock(&self.seen);
        let first = !std::mem::replace(&mut seen.started, true);
        let mut popups = Vec::new();
        for adapter in self.adapters.iter() {
            for record in adapter.achievement_records() {
                let new = self.new_in(adapter.as_ref(), &record, &mut seen);
                if !first && !new.is_empty() && !self.accounts.is_hidden(adapter.id()) {
                    popups.extend(self.describe(adapter.id(), &record.store_id, new));
                }
            }
        }
        popups
    }

    /// The recent achievements in a record that haven't been seen, oldest first.
    fn new_in(&self, adapter: &dyn StoreAdapter, record: &AchievementRecord, seen: &mut Seen) -> Vec<Achievement> {
        if seen.records.get(&record.file) == Some(&record.changed) {
            return Vec::new();
        }
        let now = (self.clock)();
        let is_recent = |at: i64| (now - at).abs() <= RECENT;
        let mut new = Vec::new();
        // One that hasn't changed lately can't have anything recent in it, so most are never opened.
        if is_recent(record.changed) {
            // The store may be in the middle of writing it, so it's tried again on the next look.
            let Ok(unlocked) = adapter.unlocked(record) else { return new };
            new = unlocked;
            new.retain(|one| one.unlocked_at.as_deref().and_then(time::parse).is_some_and(is_recent) && seen.unlocked.insert((record.file.clone(), one.id.clone())));
            new.sort_by(|a, b| a.unlocked_at.cmp(&b.unlocked_at));
        }
        seen.records.insert(record.file.clone(), record.changed);
        new
    }

    fn describe(&self, store: StoreId, store_id: &str, mut new: Vec<Achievement>) -> Vec<Popup> {
        let game = self.library.name_at(store, store_id).unwrap_or_else(|| store.name().to_owned());
        // Never "and 1 more", because showing it takes no more room.
        let rest = if new.len() > MOST_AT_ONCE + 1 { new.split_off(MOST_AT_ONCE).len() } else { 0 };
        let mut popups: Vec<Popup> = new
            .into_iter()
            .map(|one| Popup { title: one.name, description: one.description, game: game.clone(), picture: one.picture.map(|name| achievement_picture(store, store_id, &name)), price: false })
            .collect();
        if rest > 0 {
            popups.push(Popup { title: format!("{rest} more achievements"), description: "Open the game’s page in Aether to see them all.".into(), game, picture: None, price: false });
        }
        popups
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, AtomicI64, Ordering::SeqCst};

    use super::*;
    use crate::library::OwnedBy;
    use crate::shared::GameKind;
    use crate::stores::{FoundGame, StoreScan};
    use crate::{Error, Result};

    const NOW: i64 = 1_800_000_000_000;

    /// A made-up store with one game.
    #[derive(Default)]
    struct Store {
        changed: AtomicI64,
        busy: AtomicBool,
        hidden: AtomicBool,
        unlocked: Mutex<Vec<(String, i64)>>,
    }

    impl Store {
        fn unlock(&self, id: &str, at: i64) {
            lock(&self.unlocked).push((id.into(), at));
            self.touch(at);
        }

        fn touch(&self, at: i64) {
            self.changed.store(at, SeqCst);
        }
    }

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            Ok(StoreScan { found: true, games: vec![FoundGame::new("7", "Test game", GameKind::Game)], problems: vec![], ..StoreScan::default() })
        }

        fn achievement_records(&self) -> Vec<AchievementRecord> {
            vec![AchievementRecord { file: "/record".into(), store_id: "7".into(), changed: self.changed.load(SeqCst) }]
        }

        fn unlocked(&self, _: &AchievementRecord) -> Result<Vec<Achievement>> {
            if self.busy.load(SeqCst) {
                return Err(Error::Other("no"));
            }
            let one = |(id, at): &(String, i64)| Achievement {
                id: id.clone(),
                name: format!("{id} name"),
                description: "Words".into(),
                hidden: false,
                unlocked: true,
                unlocked_at: time::iso(*at),
                progress: None,
                rarity: None,
                picture: Some("a.jpg".into()),
            };
            Ok(lock(&self.unlocked).iter().map(one).collect())
        }
    }

    struct Owned(Arc<Store>);

    impl OwnedGames for Owned {
        fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
            Vec::new()
        }

        fn is_hidden(&self, _: StoreId) -> bool {
            self.0.hidden.load(SeqCst)
        }
    }

    fn watching(store: &Arc<Store>) -> Unlocks {
        let adapters: Adapters = Arc::new(vec![Arc::clone(store) as Arc<dyn StoreAdapter>]);
        let accounts = Arc::new(Owned(Arc::clone(store)));
        let library = Arc::new(Library::new(Arc::clone(&adapters), accounts.clone(), Arc::new(|_| Ok(())), Box::new(|_| Ok(()))));
        Unlocks::new(adapters, library, accounts, Arc::new(|| NOW))
    }

    fn titles(unlocks: &Unlocks) -> Vec<String> {
        unlocks.look().into_iter().map(|popup| popup.title).collect()
    }

    #[test]
    fn shows_a_new_achievement_once_with_its_game_and_picture() {
        let store = Arc::new(Store::default());
        store.unlock("before", NOW - 5000);
        let unlocks = watching(&store);
        assert_eq!(unlocks.look(), []);
        store.unlock("first", NOW - 1000);
        let picture = Some(achievement_picture(StoreId::Steam, "7", "a.jpg"));
        assert_eq!(unlocks.look(), [Popup { title: "first name".into(), description: "Words".into(), game: "Test game".into(), picture, price: false }]);
        assert_eq!(unlocks.look(), []);
        // The store writes the same thing again.
        store.touch(NOW);
        assert_eq!(unlocks.look(), []);
    }

    #[test]
    fn says_nothing_about_old_ones_a_store_brings_back() {
        let store = Arc::new(Store::default());
        let unlocks = watching(&store);
        assert_eq!(unlocks.look(), []);
        store.unlock("old", NOW - 60 * MINUTE);
        store.touch(NOW);
        assert_eq!(unlocks.look(), []);
    }

    #[test]
    fn tries_again_if_the_record_is_being_written() {
        let store = Arc::new(Store::default());
        let unlocks = watching(&store);
        unlocks.look();
        store.unlock("first", NOW);
        store.busy.store(true, SeqCst);
        assert_eq!(unlocks.look(), []);
        store.busy.store(false, SeqCst);
        assert_eq!(titles(&unlocks), ["first name"]);
    }

    #[test]
    fn puts_many_at_once_together() {
        let store = Arc::new(Store::default());
        let unlocks = watching(&store);
        unlocks.look();
        let unlock = |count: i64, from: &str| (0..count).for_each(|i| store.unlock(&format!("{from}{i}"), NOW - 100 + i));
        unlock(4, "a");
        assert_eq!(titles(&unlocks), ["a0 name", "a1 name", "a2 name", "a3 name"]);
        store.touch(NOW - 1000);
        unlock(37, "b");
        assert_eq!(titles(&unlocks), ["b0 name", "b1 name", "b2 name", "34 more achievements"]);
    }

    #[test]
    fn stays_quiet_about_a_store_the_owner_disconnected() {
        let store = Arc::new(Store::default());
        let unlocks = watching(&store);
        unlocks.look();
        store.hidden.store(true, SeqCst);
        store.unlock("first", NOW);
        assert_eq!(unlocks.look(), []);
    }
}
