use std::sync::LazyLock;

use regex::Regex;
use serde_json::Value;

use crate::Result;
use crate::json::{at, list, number, text};
use crate::makers::Makers;
use crate::shared::StoreId;
use crate::shop::feed::{About, Ask, Giveaway, Offer, Page, StoreFeed, Unit, moment, names, once, pence, plain};

pub(super) const FREE_GAMES: &str = "https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-GB&country=GB&allowCountries=GB";
pub(super) const ELEMENTS: &str = "/data/Catalog/searchStore/elements";

/// Far more than Epic gives away at once.
const MOST_GIVEAWAYS: usize = 40;

/// Epic's list of free games, now and coming up, with their prices.
/// Its full catalogue turns programs away, and Aether doesn't try to get round that, so it can't be searched.
pub const FEED: StoreFeed = StoreFeed { id: StoreId::Epic, page_hosts: &["store.epicgames.com"], picture_hosts: &["epicgames.com"], browse, search: None, tagged: None, made_by: None, prices: None, about };

fn slug(item: &Value) -> Option<String> {
    static SLUG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^[a-z0-9][a-z0-9-]*$").unwrap());
    let mapped = list(item, "/catalogNs/mappings").iter().chain(list(item, "/offerMappings")).filter_map(|mapping| text(mapping, "/pageSlug"));
    let product = text(item, "/productSlug").map(|slug| slug.strip_suffix("/home").map(str::to_owned).unwrap_or(slug));
    mapped.chain(product).find(|name| SLUG.is_match(name))
}

pub(super) fn epic_offer(item: &Value) -> Option<Offer> {
    let total = at(item, "/price/totalPrice");
    let pictures = list(item, "/keyImages");
    let wide = ["OfferImageWide", "DieselStoreFrontWide", "featuredMedia"].iter().find_map(|kind| pictures.iter().find(|picture| at(picture, "/type") == kind));
    Some(Offer {
        store_id: text(item, "/id")?,
        name: text(item, "/title")?,
        pence: pence(at(total, "/discountPrice"), at(total, "/currencyCode"), Unit::Pence)?,
        page: format!("https://store.epicgames.com/en-US/p/{}", slug(item)?),
        picture: wide.and_then(|picture| text(picture, "/url")).map(|address| format!("{address}?h=270&resize=1&w=480")),
        // Epic doesn't say here what kind of game it is.
        tags: Vec::new(),
        makers: Makers { developers: Vec::new(), publishers: publishers(item) },
    })
}

fn publishers(item: &Value) -> Vec<String> {
    names([at(item, "/seller/name")]).into_iter().filter(|name| name != "Epic Dev Test Account").collect()
}

fn browse(ask: Ask, _page: u32) -> Result<Page> {
    let answer = ask(FREE_GAMES)?;
    let items = list(&answer, ELEMENTS);
    Ok(Page { offers: once(items.iter().map(epic_offer)), more: false, giveaways: Some(items.iter().flat_map(giveaways).take(MOST_GIVEAWAYS).collect()) })
}

/// When Epic gives this away, now or later. A game it is still keeping secret counts too, so that Aether knows when to look again.
fn giveaways(item: &Value) -> Vec<Giveaway> {
    // Extras for a game aren't a game. Epic marks most real ones as "OTHERS".
    if text(item, "/offerType").is_some_and(|kind| matches!(kind.as_str(), "DLC" | "ADD_ON" | "CONSUMABLE" | "VIRTUAL_CURRENCY")) {
        return Vec::new();
    }
    let Some(store_id) = text(item, "/id") else { return Vec::new() };
    let times = ["/promotions/promotionalOffers", "/promotions/upcomingPromotionalOffers"].into_iter().flat_map(|kind| list(item, kind)).flat_map(|group| list(group, "/promotionalOffers"));
    times
        .filter_map(|time| {
            // The same list has ordinary sales. This is how much of the price is left to pay.
            if number(at(time, "/discountSetting/discountPercentage"))? != 0.0 {
                return None;
            }
            let (starts, ends) = (moment(at(time, "/startDate"))?, moment(at(time, "/endDate"))?);
            (starts < ends).then(|| Giveaway { store_id: store_id.clone(), starts, ends })
        })
        .collect()
}

fn about(ask: Ask, store_id: &str) -> Result<About> {
    let answer = ask(FREE_GAMES)?;
    let item = list(&answer, ELEMENTS).iter().find(|one| at(one, "/id") == store_id).unwrap_or(&Value::Null);
    // Epic repeats the name when nobody has written a description.
    let description = plain(text(item, "/description").as_deref()).filter(|words| Some(words) != text(item, "/title").as_ref());
    Ok(About { description, publishers: publishers(item), ..About::default() })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_only_games_that_are_really_given_away() {
        let time = |percent: u32| json!([{ "promotionalOffers": [{ "startDate": "2026-12-30T16:00:00.000Z", "endDate": "2026-12-31T16:00:00.000Z", "discountSetting": { "discountType": "PERCENTAGE", "discountPercentage": percent } }] }]);
        let item = |id: &str, kind: &str, now: Value, later: Value| json!({ "id": id, "title": id, "offerType": kind, "promotions": { "promotionalOffers": now, "upcomingPromotionalOffers": later } });
        let items = [
            item("free", "OTHERS", time(0), json!([])),
            item("secret", "OTHERS", json!([]), time(0)),
            item("reduced", "BASE_GAME", time(20), json!([])),
            item("costume", "ADD_ON", time(0), json!([])),
            json!({ "id": "always-free", "title": "Always free", "offerType": "BASE_GAME", "promotions": null }),
            json!("nonsense"),
        ];
        let found: Vec<Giveaway> = items.iter().flat_map(giveaways).collect();
        assert_eq!(found.iter().map(|one| one.store_id.as_str()).collect::<Vec<_>>(), ["free", "secret"]);
        assert_eq!(found[0].ends - found[0].starts, crate::time::DAY);
    }
}
