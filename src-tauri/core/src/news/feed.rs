use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::shared::StoreId;
use crate::shop::feed::{Ask, Offer, moment};
use crate::{Result, time};

/// A game with a lower price than usual.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Reduced {
    #[serde(flatten)]
    pub offer: Offer,
    /// The usual price in pence, always more than the price now.
    pub was: u32,
    /// ISO date and time, or None if the store doesn't say.
    pub ends: Option<String>,
}

/// What a store says about its sale. Nothing here is guessed: anything the store leaves out is None.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Sale {
    /// Such as "Steam Winter Sale".
    pub name: Option<String>,
    /// The store's own picture for the sale.
    pub banner: Option<String>,
    /// How many games have a lower price.
    pub count: Option<u64>,
    /// Some of those games, most popular first.
    pub games: Vec<Reduced>,
}

/// Asks through the network gate for a page instead of data.
pub type AskPage<'a> = &'a dyn Fn(&str) -> Result<String>;

/// Every store's sale comes through this, so one failing never breaks the others.
pub struct SaleFeed {
    pub id: StoreId,
    /// The store's own page of games on sale.
    pub page: &'static str,
    pub page_hosts: &'static [&'static str],
    /// The sites its pictures may come from, including anything under them.
    pub picture_hosts: &'static [&'static str],
    /// Fails if the answer isn't one Aether can read.
    pub get: fn(Ask, AskPage) -> Result<Sale>,
}

/// The most games kept for one store.
pub const MOST_GAMES: usize = 10;

/// Leaves out a game whose price isn't really lower.
pub fn reduced(offer: Option<Offer>, was: Option<u32>, ends: Option<String>) -> Option<Reduced> {
    let (offer, was) = offer.zip(was)?;
    (was > offer.pence).then_some(Reduced { offer, was, ends })
}

/// When a price stops, or None. Stores use dates far in the future to mean it doesn't.
pub fn end_date(date: &Value) -> Option<String> {
    moment(date).filter(|at| *at > 0 && *at < time::now() + 366 * time::DAY).and_then(time::iso)
}

/// The first of these games, each one once.
pub fn first_few(games: impl IntoIterator<Item = Option<Reduced>>) -> Vec<Reduced> {
    let mut found = IndexMap::new();
    for game in games.into_iter().flatten() {
        found.entry(game.offer.store_id.clone()).or_insert(game);
    }
    found.into_values().take(MOST_GAMES).collect()
}
