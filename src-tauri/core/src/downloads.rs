use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::library::{ART, Adapters};
use crate::shared::{ActionResult, GameDownload, StoreId};
use crate::shop::OpenAddress;
use crate::turns::{Shared, each, lock};

/// What the stores' own apps are downloading. Aether only watches: it can't start, pause or cancel one.
pub struct Downloads {
    adapters: Adapters,
    open: OpenAddress,
    covers: Mutex<HashMap<String, PathBuf>>,
    checking: Shared<Vec<GameDownload>>,
}

impl Downloads {
    pub fn new(adapters: Adapters, open: OpenAddress) -> Self {
        Self { adapters, open, covers: Mutex::default(), checking: Shared::default() }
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

    pub fn open_page(&self, store: StoreId) -> ActionResult {
        let name = store.name();
        let Some(address) = self.adapters.iter().find(|adapter| adapter.id() == store).and_then(|adapter| adapter.downloads_address()) else {
            return ActionResult::failed(format!("Aether can’t open {name}’s downloads. Open {name} yourself."));
        };
        match (self.open)(address) {
            Ok(()) => ActionResult::worked(format!("Asked {name} to show its downloads.")),
            Err(_) => ActionResult::failed(format!("{name} didn’t open. Open it yourself, then go to its downloads.")),
        }
    }

    /// The picture of a game that isn't in the library yet, or None for anything else.
    pub fn art_file(&self, address: &str) -> Option<PathBuf> {
        lock(&self.covers).get(address).cloned()
    }
}
