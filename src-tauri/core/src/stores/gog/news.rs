use super::shop::{CATALOGUE, FEED, gog_offer};
use crate::json::{at, list, whole};
use crate::news::feed::{AskPage, Sale, SaleFeed, first_few, reduced};
use crate::shared::StoreId;
use crate::shop::feed::{Ask, Unit, pence};
use crate::{Error, Result};

/// The same catalogue as the Store, with only reduced games. It doesn't name the sale or say when prices end.
pub const NEWS: SaleFeed = SaleFeed { id: StoreId::Gog, page: "https://www.gog.com/en/games?discounted=true", page_hosts: FEED.page_hosts, picture_hosts: FEED.picture_hosts, get };

fn get(ask: Ask, _ask_page: AskPage) -> Result<Sale> {
    let answer = ask(&format!("{CATALOGUE}&limit=20&page=1&productType=in:game&discounted=eq:true&order=desc:trending"))?;
    let count = whole(at(&answer, "/productCount")).ok_or(Error::Other("Nothing Aether could read."))?;
    let games = list(&answer, "/products").iter().map(|item| {
        let usual = at(item, "/price/baseMoney");
        reduced(gog_offer(item), pence(at(usual, "/amount"), at(usual, "/currency"), Unit::Pounds), None)
    });
    Ok(Sale { name: None, banner: None, count: Some(count), games: first_few(games) })
}
