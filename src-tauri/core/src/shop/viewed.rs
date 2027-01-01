//! The last games the owner looked at in the Store. The list is only kept here, and the owner can clear it.

use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{SavedOffer, Shop, group};
use crate::settings;
use crate::shared::{ActionResult, StoreId};

/// How many to remember.
pub const MOST_VIEWED: usize = 12;
const SAVED: &str = "viewed";

/// One store's copy of a game. A game's own id can change as more stores are found to sell it, but this doesn't.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Viewed {
    pub store: StoreId,
    pub store_id: String,
}

impl Viewed {
    fn is(&self, saved: &SavedOffer) -> bool {
        self.store == saved.store && self.store_id == saved.offer.store_id
    }
}

impl Shop {
    /// Every known copy of each game, the last one viewed first.
    pub(super) fn viewed(&self) -> Vec<Vec<Viewed>> {
        serde_json::from_value(settings::read(&self.db, SAVED)).unwrap_or_default()
    }

    /// The ids of the ones that are for sale now.
    pub(super) fn viewed_in(&self, games: &IndexMap<String, Vec<SavedOffer>>) -> Vec<String> {
        let mut ids: Vec<String> = Vec::new();
        for copies in self.viewed() {
            let found = games.iter().find(|(_, offers)| offers.iter().any(|offer| copies.iter().any(|copy| copy.is(offer))));
            if let Some((id, _)) = found.filter(|(id, _)| !ids.contains(id)) {
                ids.push(id.clone());
            }
        }
        ids
    }

    /// Puts a game at the front. If that can't be saved, the list stays as it was.
    pub fn view(&self, game_id: &str) -> Vec<String> {
        let games = group(self.offers());
        if let Some(offers) = games.get(game_id) {
            let mut all = self.viewed();
            all.retain(|copies| !offers.iter().any(|offer| copies.iter().any(|copy| copy.is(offer))));
            all.insert(0, offers.iter().map(|offer| Viewed { store: offer.store, store_id: offer.offer.store_id.clone() }).collect());
            all.truncate(MOST_VIEWED);
            settings::save(&self.db, SAVED, &json!(all));
        }
        self.viewed_in(&games)
    }

    pub fn forget_viewed(&self) -> ActionResult {
        if settings::save(&self.db, SAVED, &json!([])) { ActionResult::worked("") } else { ActionResult::failed("Aether couldn’t clear that. Close Aether, open it again, then try once more.") }
    }
}
