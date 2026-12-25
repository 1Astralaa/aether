use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use super::shop::{FEED, address, steam_offer, uk};
use crate::json::{at, list, whole};
use crate::news::feed::{AskPage, Sale, SaleFeed, end_date, first_few, reduced};
use crate::shared::StoreId;
use crate::shop::feed::{Ask, Unit, pence, plain};
use crate::{Error, Result};

const HOME: &str = "https://store.steampowered.com/?cc=GB&l=english";

/// The unofficial addresses Steam's own store pages use. No sign-in or key.
pub const NEWS: SaleFeed = SaleFeed { id: StoreId::Steam, page: "https://store.steampowered.com/specials", page_hosts: FEED.page_hosts, picture_hosts: FEED.picture_hosts, get };

/// What the page says about itself to sites that link to it.
fn link_text(page: &str, property: &str) -> Option<String> {
    let found = Regex::new(&format!(r#"<meta property="og:{property}" content="([^"<>]{{1,500}})""#)).ok()?.captures(page)?;
    plain(Some(&found[1]))
}

/// The first of a game's discounts to stop.
fn ends(item: &Value) -> Option<String> {
    list(item, "/best_purchase_option/active_discounts").iter().filter_map(|discount| end_date(at(discount, "/discount_end_date"))).min()
}

fn get(ask: Ask, ask_page: AskPage) -> Result<Sale> {
    /// Steam's own words for a sale on its front page, such as "The Steam Winter Sale is on now".
    static ON_NOW: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^The (Steam [\p{L}\p{N}][\p{L}\p{N} &’'-]{1,40} Sale) is on now\b").unwrap());

    let answer = ask(&address(
        "IStoreQueryService/Query",
        &json!({
            "query": { "start": 0, "count": 20, "sort": 11, "filters": { "released_only": true, "type_filters": { "include_games": true }, "price_filters": { "min_discount_percent": 1 } } },
            "context": uk(),
            "data_request": { "include_assets": true },
        }),
    ))?;
    let count = whole(at(&answer, "/response/metadata/total_matching_records")).ok_or(Error::Other("Nothing Aether could read."))?;
    let games = list(&answer, "/response/store_items").iter().map(|item| {
        let price = at(item, "/best_purchase_option");
        // Steam's own mark for a price that the law doesn't allow to be called a discount.
        if at(price, "/price_cannot_be_displayed_as_discount") == &Value::Bool(true) {
            return None;
        }
        // `steam_offer` has already checked that this is in pounds.
        reduced(steam_offer(item), pence(at(price, "/original_price_in_cents"), &json!("GBP"), Unit::Pence), ends(item))
    });
    let games = first_few(games);
    // The prices are still worth showing if the front page can't be read.
    let home = ask_page(HOME).unwrap_or_default();
    let name = link_text(&home, "description").and_then(|words| Some(ON_NOW.captures(&words)?[1].to_owned()));
    Ok(Sale { banner: name.as_ref().and_then(|_| link_text(&home, "image")), name, count: Some(count), games })
}
