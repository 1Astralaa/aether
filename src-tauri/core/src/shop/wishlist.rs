//! The games the owner wants, and saying when one costs less. The list is only ever kept here: no store is asked about
//! the owner's own, or told about this one.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use indexmap::IndexMap;
use rusqlite::{OptionalExtension, params};

use super::feed::{Priced, StoreFeed};
use super::viewed::Viewed;
use super::{KEEP_FOR, SavedOffer, Shop, group, listed};
use crate::Result;
use crate::same_name::same_name;
use crate::settings::Settings;
use crate::shared::{Popup, StoreId, Wish, WishAlert, WishChange, WishPrice, Wishlist};
use crate::time::{self, MINUTE};
use crate::turns::{each, lock};

/// More than any game costs, and the most a store's price can be.
pub const HIGHEST_TARGET: u32 = 99_999;
/// How long to leave a store alone after it didn't answer.
const WAIT_AFTER_FAILING: i64 = 10 * MINUTE;
/// How many pop-ups one look can show before the rest are only counted.
const MOST_POPUPS: usize = 3;
const NOT_SAVED: &str = "Aether couldn’t save that. Close Aether, open it again, then try once more.";
const GONE: &str = "That game isn’t on your wishlist any more.";

struct Saved {
    id: i64,
    name: String,
    added_pence: Option<u32>,
    alert: WishAlert,
    /// What a price has to be under for the next alert.
    below: Option<u32>,
    is_new: bool,
    copies: Vec<Copy>,
}

struct Copy {
    store: StoreId,
    store_id: String,
    was: Option<u32>,
    checked_at: String,
}

type Games = IndexMap<String, Vec<SavedOffer>>;

impl Saved {
    /// The game for sale that this is about, if any store sells it now.
    fn find<'a>(&self, games: &'a Games) -> Option<(&'a String, &'a Vec<SavedOffer>)> {
        let is_mine = |saved: &SavedOffer| self.copies.iter().any(|copy| copy.store == saved.store && copy.store_id == saved.offer.store_id);
        games.iter().find(|(_, copies)| copies.iter().any(is_mine))
    }

    fn was(&self, copy: &SavedOffer) -> Option<u32> {
        let known = self.copies.iter().find(|one| one.store == copy.store && one.store_id == copy.offer.store_id)?;
        known.was.filter(|was| *was > copy.offer.pence)
    }
}

fn lowest(copies: &[SavedOffer]) -> Option<&SavedOffer> {
    copies.iter().min_by_key(|copy| copy.offer.pence)
}

/// Whether this price is worth an alert, and what the next one has to be under.
fn judge(alert: WishAlert, below: Option<u32>, pence: u32) -> (bool, Option<u32>) {
    match alert {
        WishAlert::Off => (false, Some(pence)),
        WishAlert::Drop => (below.is_some_and(|below| pence < below), Some(pence)),
        // Going back over the owner's price makes the next time news again.
        WishAlert::Price { pence: target } if pence > target => (false, Some(target + 1)),
        WishAlert::Price { pence: target } if pence < below.unwrap_or(target + 1) => (true, Some(pence)),
        WishAlert::Price { .. } => (false, below),
    }
}

fn money(pence: u32) -> String {
    if pence == 0 { "Free".into() } else { format!("£{}.{:02}", pence / 100, pence % 100) }
}

fn popup(wish: &Saved, copy: &SavedOffer, picture: Option<String>) -> Popup {
    let game = match (wish.alert, wish.below) {
        (WishAlert::Price { pence }, _) => format!("At your price of {}", money(pence)),
        (_, Some(before)) => format!("Down from {}", money(before)),
        _ => "Cheaper on your wishlist".into(),
    };
    let description = format!("{} on {}", money(copy.offer.pence), copy.store.name());
    Popup { title: wish.name.clone(), description, game, picture, price: true }
}

impl Shop {
    fn wishes(&self) -> Vec<Saved> {
        let read = self.db.with(|db| {
            let mut copies: HashMap<i64, Vec<Copy>> = HashMap::new();
            let mut ask = db.prepare("SELECT wish, store, store_id, was, checked_at FROM wish_copy")?;
            let mut rows = ask.query([])?;
            while let Some(row) = rows.next()? {
                if let Some(store) = StoreId::read(&row.get::<_, String>(1)?) {
                    copies.entry(row.get(0)?).or_default().push(Copy { store, store_id: row.get(2)?, was: row.get(3)?, checked_at: row.get(4)? });
                }
            }
            db.prepare("SELECT id, name, added_pence, alert, target, below, unseen FROM wish WHERE removed = 0 ORDER BY id DESC")?
                .query_map([], |row| {
                    let id = row.get(0)?;
                    let alert = match (row.get::<_, String>(3)?.as_str(), row.get(4)?) {
                        ("price", Some(pence)) => WishAlert::Price { pence },
                        ("off", _) => WishAlert::Off,
                        _ => WishAlert::Drop,
                    };
                    Ok(Saved { id, name: row.get(1)?, added_pence: row.get(2)?, alert, below: row.get(5)?, is_new: row.get(6)?, copies: copies.remove(&id).unwrap_or_default() })
                })?
                .collect()
        });
        read.unwrap_or_default()
    }

    /// Remembers every store that is now known to sell a game on the wishlist.
    pub(super) fn link_wishes(&self) {
        let wishes = self.wishes();
        if wishes.is_empty() {
            return;
        }
        let games = group(self.offers());
        let _ = self.db.in_one_go(|db| {
            for wish in &wishes {
                let Some((_, copies)) = wish.find(&games) else { continue };
                for SavedOffer { store, offer, checked_at } in copies {
                    let added = db.execute(
                        "INSERT OR IGNORE INTO wish_copy (wish, store, store_id, name, page, picture, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        params![wish.id, store.id(), offer.store_id, offer.name, offer.page, offer.picture, checked_at],
                    )?;
                    // Finding another store that was cheaper all along isn't a drop. A giveaway is still worth saying.
                    if added > 0 && offer.pence > 0 && wish.alert == WishAlert::Drop {
                        db.execute("UPDATE wish SET below = min(below, ?) WHERE id = ?", params![offer.pence, wish.id])?;
                    }
                }
            }
            Ok(())
        });
    }

    /// Asks these stores what the games on the wishlist cost, and these ones the owner viewed. Gives back anything that went wrong, in plain words.
    /// The turn must be taken already.
    pub(super) fn price_wishes(&self, feeds: &[&StoreFeed], viewed: &[Vec<Viewed>]) -> Vec<String> {
        let wishes = self.wishes();
        let mut asks = Vec::new();
        for feed in feeds {
            let wished = wishes.iter().flat_map(|wish| &wish.copies).map(|copy| (copy.store, copy.store_id.as_str()));
            let seen = viewed.iter().flatten().map(|copy| (copy.store, copy.store_id.as_str()));
            let ids: HashSet<&str> = wished.chain(seen).filter(|(store, _)| *store == feed.id).map(|(_, id)| id).collect();
            if let Some(prices) = feed.prices.filter(|_| !ids.is_empty()) {
                let mut ids: Vec<String> = ids.into_iter().map(str::to_owned).collect();
                ids.sort();
                asks.push((feed.id, prices, ids));
            }
        }
        let reason = match (wishes.is_empty(), viewed.is_empty()) {
            (_, true) => "Checked prices for your wishlist",
            (true, false) => "Checked prices for games you viewed",
            (false, false) => "Checked prices for your wishlist and games you viewed",
        };
        let answers = each(&asks, asks.len(), |(_, prices, ids)| prices(&|address| self.ask(address, reason), ids));
        let mut failed = Vec::new();
        for ((store, _, ids), answer) in asks.iter().zip(answers) {
            if answer.and_then(|found| self.save_prices(*store, ids, &found)).is_err() {
                failed.push(*store);
            }
        }
        if failed.is_empty() { Vec::new() } else { vec![format!("{} couldn’t be reached, so some games or prices may be missing or out of date.", listed(&failed))] }
    }

    fn save_prices(&self, store: StoreId, ids: &[String], found: &[Priced]) -> Result<()> {
        let at = time::stamp(&self.clock);
        self.db.in_one_go(|db| {
            for id in ids {
                let Some(Priced { pence, was, .. }) = found.iter().find(|one| one.store_id == *id) else {
                    // It isn't for sale now. What is kept with the wishlist is enough to ask again.
                    db.execute("DELETE FROM price WHERE store = ? AND store_id = ?", [store.id(), id])?;
                    db.execute("UPDATE wish_copy SET was = NULL, checked_at = ? WHERE store = ? AND store_id = ?", [&at, store.id(), id])?;
                    continue;
                };
                db.execute("UPDATE wish_copy SET was = ?, checked_at = ? WHERE store = ? AND store_id = ?", params![was, at, store.id(), id])?;
                let changed = db.execute("UPDATE price SET pence = ?, checked_at = ? WHERE store = ? AND store_id = ?", params![pence, at, store.id(), id])?;
                if changed == 0 {
                    db.execute(
                        "INSERT INTO price (store, store_id, name, pence, page, picture, checked_at) SELECT store, store_id, name, ?, page, picture, ? FROM wish_copy WHERE store = ? AND store_id = ? LIMIT 1",
                        params![pence, at, store.id(), id],
                    )?;
                }
            }
            Ok(())
        })
    }
}

/// The owner's wishlist.
pub struct WishBook {
    pub(super) shop: Arc<Shop>,
    pub(super) settings: Arc<Settings>,
    /// When each store last failed to answer.
    failed: Mutex<HashMap<StoreId, i64>>,
    /// One look at a time, so no alert is given twice.
    looking: Mutex<()>,
}

impl WishBook {
    pub fn new(shop: Arc<Shop>, settings: Arc<Settings>) -> Self {
        let book = Self { shop, settings, failed: Mutex::default(), looking: Mutex::default() };
        // Undo only lasts until Aether closes.
        book.forget_removed();
        book
    }

    /// The list and the last prices found. Never connects.
    pub fn get(&self) -> Wishlist {
        let games = group(self.shop.offers());
        let mine = self.owned();
        let mut checked_at: Option<String> = None;
        let wishes = self.shop.wishes().into_iter().map(|wish| {
            let (game, copies) = wish.find(&games).map(|(id, copies)| (Some(id.clone()), &copies[..])).unwrap_or_default();
            for copy in copies {
                if checked_at.as_ref().is_none_or(|oldest| copy.checked_at < *oldest) {
                    checked_at = Some(copy.checked_at.clone());
                }
            }
            let mut prices: Vec<WishPrice> = copies.iter().map(|copy| WishPrice { store: copy.store, pence: copy.offer.pence, was: wish.was(copy) }).collect();
            prices.sort_by_key(|price| price.pence);
            Wish {
                id: wish.id,
                game,
                cover: copies.iter().find_map(|copy| copy.offer.picture.as_ref()).map(|picture| self.shop.pictures.show(picture)),
                prices,
                owned_on: mine.get(&same_name(&wish.name)).cloned().unwrap_or_default(),
                name: wish.name,
                alert: wish.alert,
                added_pence: wish.added_pence,
                is_new: wish.is_new,
            }
        });
        let games = wishes.collect();
        Wishlist { games, checked_at, popups: self.settings.price_popups(), free: self.free(&mine), free_popups: self.settings.free_popups() }
    }

    pub(super) fn owned(&self) -> HashMap<String, Vec<StoreId>> {
        let mut mine: HashMap<String, Vec<StoreId>> = HashMap::new();
        for game in (self.shop.library)() {
            mine.entry(same_name(&game.name)).or_default().extend(game.stores);
        }
        mine
    }

    /// Adds a game from the Store, by its id there. Starts by saying each time it gets cheaper.
    pub fn add(&self, game_id: &str) -> WishChange {
        self.forget_removed();
        let games = group(self.shop.offers());
        let Some(copies) = games.get(game_id) else { return self.failed("Aether can’t find that game any more. Refresh the Store, then try again.") };
        if self.shop.wishes().iter().any(|wish| wish.find(&games).is_some_and(|(id, _)| id == game_id)) {
            return self.worked("");
        }
        let name = &copies[0].offer.name;
        let pence = lowest(copies).map(|copy| copy.offer.pence);
        let added = self.shop.db.in_one_go(|db| {
            db.execute("INSERT INTO wish (name, added_pence, alert, below) VALUES (?, ?, 'drop', ?)", params![name, pence, pence])?;
            let id = db.last_insert_rowid();
            for SavedOffer { store, offer, checked_at } in copies {
                db.execute(
                    "INSERT INTO wish_copy (wish, store, store_id, name, page, picture, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    params![id, store.id(), offer.store_id, offer.name, offer.page, offer.picture, checked_at],
                )?;
            }
            Ok(())
        });
        if added.is_err() { self.failed(NOT_SAVED) } else { self.worked("") }
    }

    /// It can be put back until another is added or removed, or Aether closes.
    pub fn remove(&self, id: i64) -> WishChange {
        self.forget_removed();
        self.change(id, |db| db.execute("UPDATE wish SET removed = 1 WHERE id = ?", [id]))
    }

    pub fn restore(&self, id: i64) -> WishChange {
        self.change(id, |db| db.execute("UPDATE wish SET removed = 0 WHERE id = ?", [id]))
    }

    fn forget_removed(&self) {
        let _ = self.shop.db.in_one_go(|db| {
            db.execute("DELETE FROM wish WHERE removed = 1", [])?;
            db.execute("DELETE FROM wish_copy WHERE wish NOT IN (SELECT id FROM wish)", [])?;
            Ok(())
        });
    }

    /// Chooses when to say that a game costs less. If it already costs that little, only a lower price is news.
    pub fn set_alert(&self, id: i64, alert: WishAlert) -> WishChange {
        let (kind, target) = match alert {
            WishAlert::Drop => ("drop", None),
            WishAlert::Off => ("off", None),
            WishAlert::Price { pence } if pence > HIGHEST_TARGET => return self.failed(format!("Type a price up to {}.", money(HIGHEST_TARGET))),
            WishAlert::Price { pence } => ("price", Some(pence)),
        };
        let games = group(self.shop.offers());
        let now = self.shop.wishes().iter().find(|wish| wish.id == id).and_then(|wish| lowest(wish.find(&games)?.1)).map(|copy| copy.offer.pence);
        let below = now.and_then(|pence| judge(alert, None, pence).1);
        self.change(id, |db| db.execute("UPDATE wish SET alert = ?, target = ?, below = ? WHERE id = ?", params![kind, target, below, id]))
    }

    /// The owner has looked at the wishlist, so nothing on it is new.
    pub fn seen(&self) {
        self.shop.free_seen();
        let _ = self.shop.db.with(|db| db.execute("UPDATE wish SET unseen = 0", []));
    }

    pub fn set_popups(&self, on: bool) -> WishChange {
        let saved = self.settings.save_price_popups(on);
        WishChange { ok: saved.ok, message: saved.message, wishlist: self.get() }
    }

    pub fn set_free_popups(&self, on: bool) -> WishChange {
        let saved = self.settings.save_free_popups(on);
        WishChange { ok: saved.ok, message: saved.message, wishlist: self.get() }
    }

    /// Asks the stores about these games, and Epic what it is giving away. Leaves alone any store asked in the last few hours, unless `force` is true.
    pub fn check(&self, force: bool) -> WishChange {
        if !self.shop.gate.online() {
            return self.failed("Aether is Offline. Switch it to Online at the top, then check again.");
        }
        let _turn = lock(&self.shop.turn);
        self.shop.link_wishes();
        let due = self.due(force);
        // A store that can't be asked about just some games gives its whole short list instead.
        let (few, whole): (Vec<&StoreFeed>, Vec<&StoreFeed>) = due.iter().partition(|feed| feed.prices.is_some());
        let mut problems = self.shop.price_wishes(&few, &[]);
        if !whole.is_empty() {
            problems.extend(self.shop.round(&whole, Some(0)));
        }
        let still = self.due(false);
        let mut failed = lock(&self.failed);
        for feed in due {
            if still.iter().any(|one| one.id == feed.id) {
                failed.insert(feed.id, (self.shop.clock)());
            } else {
                failed.remove(&feed.id);
            }
        }
        // Going Offline partway isn't a problem with the stores.
        if problems.is_empty() || !self.shop.gate.online() { self.worked("") } else { self.failed(problems.join(" ")) }
    }

    /// The stores to ask. Epic is one even if the wishlist is empty, to hear about any game it gives away.
    fn due(&self, force: bool) -> Vec<&'static StoreFeed> {
        let wishes = self.shop.wishes();
        let progress = self.shop.progress();
        let is_old = |at: &str| time::age(&self.shop.clock, Some(at)).is_none_or(|age| age >= KEEP_FOR);
        let is_due = |feed: &&StoreFeed| {
            if feed.prices.is_none() {
                return force || progress.get(&feed.id).is_none_or(|place| is_old(&place.checked_at) || self.shop.giveaways_changed(&place.checked_at));
            }
            wishes.iter().flat_map(|wish| &wish.copies).any(|copy| copy.store == feed.id && (force || is_old(&copy.checked_at)))
        };
        self.shop.feeds.iter().filter(is_due).collect()
    }

    /// Checks any prices that are due while Online, then gives a pop-up for each game that is newly cheap enough or free.
    /// Prices the Store has loaded since count too. While a game is being played nothing is said, and the next look
    /// after it closes says it instead.
    pub fn look(&self, playing: impl FnOnce() -> bool) -> Vec<Popup> {
        let _looking = lock(&self.looking);
        if self.shop.gate.online() {
            let now = (self.shop.clock)();
            let waiting = |feed: &&StoreFeed| lock(&self.failed).get(&feed.id).is_some_and(|at| (0..WAIT_AFTER_FAILING).contains(&(now - at)));
            let due = self.due(false);
            if !due.is_empty() && !due.iter().any(waiting) {
                self.check(false);
            }
        }
        if (self.shop.wishes().is_empty() && !self.has_new_giveaway()) || playing() {
            return Vec::new();
        }
        self.shop.link_wishes();
        let mut popups = self.judge_all();
        if !self.settings.price_popups() {
            popups.clear();
        }
        // One game never gets two pop-ups for the same news.
        let free = self.tell_free();
        if self.settings.free_popups() {
            let said: HashSet<String> = popups.iter().map(|popup| same_name(&popup.title)).collect();
            popups.extend(free.into_iter().filter(|popup| !said.contains(&same_name(&popup.title))));
        }
        popups
    }

    fn judge_all(&self) -> Vec<Popup> {
        let games = group(self.shop.offers());
        let mine = self.owned();
        let wishes = self.shop.wishes();
        let mut popups = Vec::new();
        let saved = self.shop.db.in_one_go(|db| {
            for wish in &wishes {
                let Some(copy) = wish.find(&games).and_then(|(_, copies)| lowest(copies)) else { continue };
                let pence = copy.offer.pence;
                let (fires, below) = judge(wish.alert, wish.below, pence);
                let fires = fires && !mine.contains_key(&same_name(&wish.name));
                if fires || below != wish.below {
                    db.execute("UPDATE wish SET below = ?, unseen = max(unseen, ?) WHERE id = ?", params![below, fires, wish.id])?;
                }
                if fires {
                    popups.push(popup(wish, copy, copy.offer.picture.as_ref().map(|picture| self.shop.pictures.show(picture))));
                }
            }
            Ok(())
        });
        if saved.is_err() {
            // It would say the same again at every look.
            return Vec::new();
        }
        let rest = popups.len().saturating_sub(MOST_POPUPS);
        if rest > 1 {
            popups.truncate(MOST_POPUPS);
            popups.push(Popup { title: format!("{rest} more games"), description: "Open your wishlist in Aether to see them all.".into(), game: "Cheaper on your wishlist".into(), picture: None, price: true });
        }
        popups
    }

    /// `change` gives how many it changed.
    fn change(&self, id: i64, change: impl FnOnce(&rusqlite::Connection) -> rusqlite::Result<usize>) -> WishChange {
        let changed = self.shop.db.with(|db| {
            let there = db.query_row("SELECT 1 FROM wish WHERE id = ?", [id], |_| Ok(())).optional()?;
            if there.is_none() { Ok(0) } else { change(db) }
        });
        match changed {
            Ok(0) => self.failed(GONE),
            Ok(_) => self.worked(""),
            Err(_) => self.failed(NOT_SAVED),
        }
    }

    fn worked(&self, message: impl Into<String>) -> WishChange {
        WishChange { ok: true, message: message.into(), wishlist: self.get() }
    }

    fn failed(&self, message: impl Into<String>) -> WishChange {
        WishChange { ok: false, message: message.into(), wishlist: self.get() }
    }
}
