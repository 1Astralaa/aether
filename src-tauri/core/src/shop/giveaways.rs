//! The games a store gives away for a while, and saying when there is a new one. Only Epic does this, and its list of
//! them is the same one the Store shows. Aether never claims a game: the owner does that on Epic's own page.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::json;

use super::feed::Giveaway;
use super::wishlist::WishBook;
use super::{SavedOffer, Shop, group};
use crate::same_name::same_name;
use crate::settings::{read, save};
use crate::shared::{FreeGame, Popup, StoreId};
use crate::time::{self, HOUR, MINUTE};

/// When to look again after a giveaway starts or ends. The second is in case Epic's list was slow to change.
const LOOK_AFTER: [i64; 2] = [5 * MINUTE, HOUR];
const LISTED: &str = "giveaways";
const TOLD: &str = "giveaways_told";

/// One that the owner has been told about, kept until it ends.
#[derive(Clone, Serialize, Deserialize)]
struct Told {
    store_id: String,
    starts: i64,
    ends: i64,
    unseen: bool,
}

struct Free {
    /// Its id in `StoreData`.
    game: String,
    saved: SavedOffer,
    giveaway: Giveaway,
}

impl Shop {
    pub(super) fn save_giveaways(&self, found: &[Giveaway]) {
        // If this fails, the last ones still show until they end.
        save(&self.db, LISTED, &json!(found));
    }

    fn giveaways(&self) -> Vec<Giveaway> {
        serde_json::from_value(read(&self.db, LISTED)).unwrap_or_default()
    }

    fn told(&self) -> Vec<Told> {
        serde_json::from_value(read(&self.db, TOLD)).unwrap_or_default()
    }

    /// Whether a giveaway has started or ended since Epic was asked, so its list is probably different now.
    pub(super) fn giveaways_changed(&self, checked_at: &str) -> bool {
        let (Some(checked), now) = (time::parse(checked_at), (self.clock)()) else { return true };
        let times = self.giveaways().into_iter().flat_map(|one| [one.starts, one.ends]);
        times.flat_map(|at| LOOK_AFTER.map(|wait| at.saturating_add(wait))).any(|at| checked < at && at <= now)
    }

    /// What is free now. Epic has to have said so since it started, because a plan can change.
    fn free_now(&self) -> Vec<Free> {
        let giveaways = self.giveaways();
        if giveaways.is_empty() {
            return Vec::new();
        }
        let now = (self.clock)();
        let mut free = Vec::new();
        for (game, copies) in group(self.offers()) {
            for saved in copies.into_iter().filter(|copy| copy.store == StoreId::Epic && copy.offer.pence == 0) {
                let checked = time::parse(&saved.checked_at).unwrap_or_default();
                let is_on = |one: &&Giveaway| one.store_id == saved.offer.store_id && one.starts <= checked && (one.starts..one.ends).contains(&now);
                if let Some(giveaway) = giveaways.iter().find(is_on).cloned() {
                    free.push(Free { game: game.clone(), saved, giveaway });
                }
            }
        }
        free
    }

    pub(super) fn free_seen(&self) {
        let mut told = self.told();
        if told.iter().any(|one| one.unseen) {
            told.iter_mut().for_each(|one| one.unseen = false);
            save(&self.db, TOLD, &json!(told));
        }
    }
}

fn is_same(told: &Told, giveaway: &Giveaway) -> bool {
    told.store_id == giveaway.store_id && told.starts == giveaway.starts
}

impl WishBook {
    /// What is free now, for the page. `mine` is what the owner has, by name.
    pub(super) fn free(&self, mine: &HashMap<String, Vec<StoreId>>) -> Vec<FreeGame> {
        let told = self.shop.told();
        let games = self.shop.free_now().into_iter().map(|Free { game, saved: SavedOffer { offer, .. }, giveaway }| FreeGame {
            game,
            cover: offer.picture.as_ref().map(|picture| self.shop.pictures.show(picture)),
            ends: time::iso(giveaway.ends).unwrap_or_default(),
            owned_on: mine.get(&same_name(&offer.name)).cloned().unwrap_or_default(),
            is_new: told.iter().any(|one| one.unseen && is_same(one, &giveaway)),
            name: offer.name,
        });
        games.collect()
    }

    pub(super) fn has_new_giveaway(&self) -> bool {
        let told = self.shop.told();
        self.shop.free_now().iter().any(|free| !told.iter().any(|one| is_same(one, &free.giveaway)))
    }

    /// A pop-up for each one that the owner hasn't been told about. Having it at another store doesn't count, because
    /// this would be a second copy, but having it at Epic does.
    pub(super) fn tell_free(&self) -> Vec<Popup> {
        let now = (self.shop.clock)();
        let mine = self.owned();
        let before = json!(self.shop.told());
        let mut told = self.shop.told();
        let mut popups = Vec::new();
        for Free { saved: SavedOffer { offer, .. }, giveaway, .. } in self.shop.free_now() {
            if let Some(known) = told.iter_mut().find(|one| is_same(one, &giveaway)) {
                known.ends = giveaway.ends;
                continue;
            }
            let has_it = mine.get(&same_name(&offer.name)).is_some_and(|stores| stores.contains(&StoreId::Epic));
            told.push(Told { store_id: giveaway.store_id, starts: giveaway.starts, ends: giveaway.ends, unseen: !has_it });
            if !has_it {
                popups.push(Popup {
                    title: offer.name,
                    description: format!("Get it by {}", time::day_and_time(giveaway.ends)),
                    game: "Free to keep on Epic".into(),
                    picture: offer.picture.as_ref().map(|picture| self.shop.pictures.show(picture)),
                    price: true,
                });
            }
        }
        told.retain(|one| one.ends > now);
        let after = json!(told);
        // If it can't be written down, it would say the same again at every look.
        if after == before || save(&self.shop.db, TOLD, &after) { popups } else { Vec::new() }
    }
}
