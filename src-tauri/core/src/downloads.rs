use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::library::{ART, Adapters};
use crate::shared::{ActionResult, FinishedDownload, GameDownload, StoreId};
use crate::shop::OpenAddress;
use crate::time;
use crate::turns::{Shared, each, lock};

/// What the stores' own apps are downloading. Aether only watches: it can't start, pause or cancel one.
pub struct Downloads {
    adapters: Adapters,
    open: OpenAddress,
    covers: Mutex<HashMap<String, PathBuf>>,
    checking: Shared<Vec<GameDownload>>,
    finished_covers: Mutex<HashMap<String, PathBuf>>,
    checking_finished: Shared<Vec<FinishedDownload>>,
}

impl Downloads {
    pub fn new(adapters: Adapters, open: OpenAddress) -> Self {
        Self { adapters, open, covers: Mutex::default(), checking: Shared::default(), finished_covers: Mutex::default(), checking_finished: Shared::default() }
    }

    /// Asked for every few seconds, so a slow look is shared instead of piling up.
    pub fn get(&self) -> Vec<GameDownload> {
        self.checking.run(|| {
            let mut covers = HashMap::new();
            let mut all = Vec::new();
            for (adapter, found) in self.adapters.iter().zip(each(&self.adapters, self.adapters.len(), |adapter| adapter.downloads())) {
                let store = adapter.id();
                all.extend(found.into_iter().map(|download| {
                    let cover = download.cover_file.map(|file| {
                        let address = format!("{ART}{}/{}/cover", store.id(), download.store_id);
                        covers.insert(address.clone(), file);
                        address
                    });
                    GameDownload {
                        id: format!("{}:{}", store.id(), download.store_id),
                        name: download.name,
                        cover,
                        store,
                        status: download.status,
                        update: download.update,
                        total_bytes: download.total_bytes,
                        done_bytes: download.done_bytes,
                        estimated: download.estimated,
                        speed: download.speed,
                    }
                }));
            }
            *lock(&self.covers) = covers;
            // The active one first.
            all.sort_by_cached_key(|download| (download.status, download.name.to_lowercase()));
            all
        })
    }

    /// What has finished on the owner's own day, newest first. It comes from the stores' records each time, so Aether saves nothing.
    pub fn finished_today(&self, now: i64) -> Vec<FinishedDownload> {
        self.checking_finished.run(|| {
            let today = time::local_day(now);
            let since = time::day_start(today);
            let mut covers = HashMap::new();
            let mut all = Vec::new();
            for (adapter, found) in self.adapters.iter().zip(each(&self.adapters, self.adapters.len(), |adapter| adapter.finished_downloads(since))) {
                let store = adapter.id();
                // A time after today means the PC's clock has changed since.
                all.extend(found.into_iter().filter(|one| time::local_day(one.at) == today).filter_map(|one| {
                    let finished_at = time::iso(one.at)?;
                    let cover = one.cover_file.map(|file| {
                        let address = format!("{ART}{}/{}/cover", store.id(), one.store_id);
                        covers.insert(address.clone(), file);
                        address
                    });
                    let id = format!("{}:{}", store.id(), one.store_id);
                    Some(FinishedDownload { id, name: one.name, cover, store, update: one.update, total_bytes: one.total_bytes, finished_at })
                }));
            }
            *lock(&self.finished_covers) = covers;
            all.sort_by(|a, b| b.finished_at.cmp(&a.finished_at));
            all
        })
    }

    pub fn open_page(&self, store: StoreId) -> ActionResult {
        let name = store.name();
        let Some(address) = self.adapters.iter().find(|adapter| adapter.id() == store).and_then(|adapter| adapter.downloads_address()) else {
            return ActionResult::failed(format!("Aether can’t open {name}’s downloads. Open {name} yourself."));
        };
        match (self.open)(address) {
            Ok(()) => ActionResult::worked(format!("Asked {name} to open.")),
            Err(_) => ActionResult::failed(format!("{name} didn’t open. Open it yourself, then go to its downloads.")),
        }
    }

    /// The picture of a game that isn't in the library yet, or None for anything else.
    pub fn art_file(&self, address: &str) -> Option<PathBuf> {
        lock(&self.covers).get(address).cloned().or_else(|| lock(&self.finished_covers).get(address).cloned())
    }
}
