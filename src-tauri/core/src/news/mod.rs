pub mod feed;
pub mod games;

use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use self::feed::{Sale, SaleFeed};
use crate::database::Database;
use crate::net::{Answer, NetworkGate, Request};
use crate::shared::{ActionResult, ReducedGame, StoreId, StoreNews};
use crate::shop::OpenAddress;
use crate::shop::feed::{address_on, address_under};
use crate::shop::pictures::Pictures;
use crate::time::{self, Clock, DAY, HOUR};
use crate::turns::{Shared, each, lock};
use crate::{Error, Result};

const WAIT: Duration = Duration::from_secs(20);
/// How long a store's answer is used before asking again.
pub const KEEP_NEWS_FOR: i64 = 6 * HOUR;
/// An answer older than this says nothing about what is on now, so it isn't shown.
pub const TOO_OLD: i64 = 2 * DAY;

/// The sales on at each store now, from the stores' own sites.
pub struct News {
    db: Database,
    gate: Arc<NetworkGate>,
    feeds: &'static [SaleFeed],
    pictures: Pictures,
    open: OpenAddress,
    clock: Clock,
    loading: Shared<Vec<StoreNews>>,
    /// The stores that couldn't be reached the last time they were asked.
    failed: Mutex<HashSet<StoreId>>,
}

impl News {
    pub fn new(db: Database, gate: Arc<NetworkGate>, feeds: &'static [SaleFeed], pictures: Pictures, open: OpenAddress, clock: Clock) -> Self {
        Self { db, gate, feeds, pictures, open, clock, loading: Shared::default(), failed: Mutex::default() }
    }

    /// What each store said last time, leaving out anything that has ended. Never connects.
    pub fn get(&self) -> Vec<StoreNews> {
        self.feeds
            .iter()
            .map(|feed| {
                let failed = lock(&self.failed).contains(&feed.id);
                let Some((sale, checked_at)) = self.current(feed.id) else {
                    return StoreNews { store: feed.id, checked_at: None, name: None, banner: None, count: None, games: Vec::new(), failed };
                };
                // Once every price has ended, so has the sale.
                let on = !self.over(&sale);
                let games = sale.games.into_iter().filter(|game| !self.ended(game.ends.as_deref())).map(|game| ReducedGame {
                    id: game.offer.store_id,
                    name: game.offer.name,
                    cover: game.offer.picture.map(|picture| self.pictures.show(&picture)),
                    pence: game.offer.pence,
                    was: game.was,
                    ends: game.ends,
                });
                StoreNews {
                    store: feed.id,
                    checked_at: Some(checked_at),
                    games: games.collect(),
                    name: sale.name.filter(|_| on),
                    banner: sale.banner.filter(|_| on).map(|banner| self.pictures.show(&banner)),
                    count: sale.count.filter(|_| on),
                    failed,
                }
            })
            .collect()
    }

    /// Asks the stores, leaving alone any asked in the last few hours unless `force` is true.
    pub fn load(&self, force: bool) -> Vec<StoreNews> {
        self.loading.run(|| {
            if self.gate.online() {
                self.ask(force);
            }
            self.get()
        })
    }

    fn ask(&self, force: bool) {
        let is_due = |feed: &&SaleFeed| match self.current(feed.id) {
            Some((sale, checked_at)) => force || self.over(&sale) || time::age(&self.clock, Some(&checked_at)).is_none_or(|age| age >= KEEP_NEWS_FOR),
            None => true,
        };
        let due: Vec<&SaleFeed> = self.feeds.iter().filter(is_due).collect();
        if due.is_empty() {
            return;
        }
        each(&due, due.len(), |feed| {
            let page = |address: &str| Ok(String::from_utf8_lossy(&self.request(address)?.body).into_owned());
            match (feed.get)(&|address| self.request(address)?.json(), &page) {
                Ok(sale) => {
                    self.save(feed, sale);
                    lock(&self.failed).remove(&feed.id);
                }
                // Going Offline partway isn't a problem with the store.
                Err(_) if !self.gate.online() => {}
                Err(_) => {
                    lock(&self.failed).insert(feed.id);
                }
            }
        });
        let kept: Vec<Sale> = self.feeds.iter().filter_map(|feed| Some(self.saved(feed.id)?.0)).collect();
        self.pictures.keep_only(kept.iter().flat_map(|sale| sale.banner.iter().chain(sale.games.iter().filter_map(|game| game.offer.picture.as_ref()))));
    }

    fn request(&self, address: &str) -> Result<Answer> {
        let answer = self.gate.request(Request::new(address, "Checked for sales", WAIT))?;
        if answer.ok() { Ok(answer) } else { Err(Error::Other("A store refused to answer.")) }
    }

    fn save(&self, feed: &SaleFeed, mut sale: Sale) {
        let on_store = |address: String| address_under(&address, feed.picture_hosts);
        sale.banner = sale.banner.and_then(on_store);
        sale.games.retain(|game| !self.ended(game.ends.as_deref()));
        for game in &mut sale.games {
            game.offer.picture = game.offer.picture.take().and_then(on_store);
        }
        let value = serde_json::to_string(&sale).unwrap_or_default();
        let _ = self.db.with(|db| db.execute("INSERT OR REPLACE INTO news (store, value, checked_at) VALUES (?, ?, ?)", (feed.id.id(), value, time::stamp(&self.clock))));
    }

    /// The last answer, and when it was given.
    fn saved(&self, store: StoreId) -> Option<(Sale, String)> {
        let read = |row: &rusqlite::Row| Ok((row.get::<_, String>(0)?, row.get(1)?));
        let (value, checked_at) = self.db.with(|db| db.query_row("SELECT value, checked_at FROM news WHERE store = ?", [store.id()], read)).ok()?;
        Some((serde_json::from_str(&value).ok()?, checked_at))
    }

    /// The saved answer, if it is recent enough to go by.
    fn current(&self, store: StoreId) -> Option<(Sale, String)> {
        self.saved(store).filter(|(_, checked_at)| time::age(&self.clock, Some(checked_at)).is_some_and(|age| age < TOO_OLD))
    }

    fn ended(&self, ends: Option<&str>) -> bool {
        ends.and_then(time::parse).is_some_and(|ends| ends <= (self.clock)())
    }

    fn over(&self, sale: &Sale) -> bool {
        !sale.games.is_empty() && sale.games.iter().all(|game| self.ended(game.ends.as_deref()))
    }

    pub fn pictures(&self) -> &Pictures {
        &self.pictures
    }

    fn feed(&self, store: StoreId) -> Option<&SaleFeed> {
        self.feeds.iter().find(|feed| feed.id == store)
    }

    /// Opens a store's page of games on sale in the owner's browser.
    pub fn open_sale(&self, store: StoreId) -> ActionResult {
        self.open_page(self.feed(store).map(|feed| feed.page), &format!("{}’s sale page", store.name()))
    }

    /// Opens one game's page. Only pages that came from that store's own answer.
    pub fn open_game(&self, store: StoreId, game_id: &str) -> ActionResult {
        let game = self.saved(store).and_then(|(sale, _)| sale.games.into_iter().find(|game| game.offer.store_id == game_id));
        let page = game.as_ref().and_then(|game| address_on(&game.offer.page, self.feed(store)?.page_hosts));
        self.open_page(page.as_deref(), &game.map_or_else(String::new, |game| format!("{} on {}", game.offer.name, store.name())))
    }

    fn open_page(&self, page: Option<&str>, what: &str) -> ActionResult {
        let Some(page) = page else { return ActionResult::failed("Aether can’t find that page any more. Refresh News, then try again.") };
        match (self.open)(page) {
            Ok(()) => ActionResult::worked(format!("Opened {what} in your browser.")),
            Err(_) => ActionResult::failed(format!("{what} didn’t open. Try again.")),
        }
    }
}
