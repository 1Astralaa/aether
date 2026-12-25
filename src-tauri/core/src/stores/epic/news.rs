use std::sync::LazyLock;

use regex::Regex;
use serde_json::Value;

use super::shop::{ELEMENTS, FEED, FREE_GAMES, epic_offer};
use crate::json::{at, list, text};
use crate::news::feed::{AskPage, Sale, SaleFeed, end_date, first_few, reduced};
use crate::shared::StoreId;
use crate::shop::feed::{Ask, Unit, pence};
use crate::{Error, Result};

const FRONT_PAGE: &str = "https://store-site-backend-static.ak.epicgames.com/storefrontLayout?locale=en-GB&country=GB";

/// The public files behind Epic's front page, which don't turn programs away as its catalogue does.
pub const NEWS: SaleFeed =
    SaleFeed { id: StoreId::Epic, page: "https://store.epicgames.com/en-US/sales-and-specials", page_hosts: FEED.page_hosts, picture_hosts: FEED.picture_hosts, get };

fn get(ask: Ask, _ask_page: AskPage) -> Result<Sale> {
    /// Epic puts the sale's name after each free game it is keeping secret, such as "Mystery Game 3 - Holiday Sale 2026".
    static SECRET_GAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^Mystery Game [0-9]{1,3} [-–] ([\p{L}\p{N}][\p{L}\p{N} &’'-]{1,40} Sale(?: [0-9]{4})?)$").unwrap());

    let front = ask(FRONT_PAGE)?;
    let parts = list(&front, "/data/Storefront/storefrontModulesPaginated/modules");
    if parts.is_empty() {
        return Err(Error::Other("Nothing Aether could read."));
    }
    let discounts = parts.iter().find(|part| at(part, "/id") == "games-on-sale").unwrap_or(&Value::Null);
    let games = list(discounts, "/offers").iter().map(|one| {
        let item = at(one, "/offer");
        // The rest are extras, such as costumes.
        if !matches!(text(item, "/offerType")?.as_str(), "BASE_GAME" | "EDITION" | "BUNDLE") {
            return None;
        }
        let total = at(item, "/price/totalPrice");
        let rules = list(item, "/price/lineOffers").iter().flat_map(|line| list(line, "/appliedRules"));
        let ends = rules.filter_map(|rule| end_date(at(rule, "/endDate"))).min();
        reduced(epic_offer(item), pence(at(total, "/originalPrice"), at(total, "/currencyCode"), Unit::Pence), ends)
    });
    let games = first_few(games);
    // The prices are still worth showing if this can't be read.
    let free = ask(FREE_GAMES).unwrap_or(Value::Null);
    let name = list(&free, ELEMENTS).iter().find_map(|item| Some(SECRET_GAME.captures(&text(item, "/title")?)?[1].to_owned()));
    Ok(Sale { name, banner: None, count: None, games })
}
