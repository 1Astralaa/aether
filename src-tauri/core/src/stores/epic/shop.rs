use std::sync::LazyLock;

use regex::Regex;
use serde_json::Value;

use crate::Result;
use crate::json::{at, list, text};
use crate::makers::Makers;
use crate::shared::StoreId;
use crate::shop::feed::{About, Ask, Offer, Page, StoreFeed, Unit, names, once, pence, plain};

pub(super) const FREE_GAMES: &str = "https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-GB&country=GB&allowCountries=GB";
pub(super) const ELEMENTS: &str = "/data/Catalog/searchStore/elements";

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
    Ok(Page { offers: once(list(&ask(FREE_GAMES)?, ELEMENTS).iter().map(epic_offer)), more: false })
}

fn about(ask: Ask, store_id: &str) -> Result<About> {
    let answer = ask(FREE_GAMES)?;
    let item = list(&answer, ELEMENTS).iter().find(|one| at(one, "/id") == store_id).unwrap_or(&Value::Null);
    // Epic repeats the name when nobody has written a description.
    let description = plain(text(item, "/description").as_deref()).filter(|words| Some(words) != text(item, "/title").as_ref());
    Ok(About { description, publishers: publishers(item), ..About::default() })
}
