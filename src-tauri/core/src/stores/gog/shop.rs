use serde_json::{Value, json};

use crate::{Error, Result};
use crate::json::{at, list, number, text};
use crate::makers::{Makers, same_maker};
use crate::same_name::same_name;
use crate::shared::StoreId;
use crate::shop::feed::{About, Ask, Made, Offer, Page, Priced, StoreFeed, Unit, address_on, encoded, names, once, pence, plain, released};
use crate::shop::tags::{Tag, on_gog};

const PAGES: &[&str] = &["www.gog.com"];
pub(super) const CATALOGUE: &str = "https://catalog.gog.com/v1/catalog?systems=in:windows&countryCode=GB&currencyCode=GBP&locale=en-US";

/// The unofficial address GOG's own catalogue page uses. No sign-in or key.
pub const FEED: StoreFeed = StoreFeed { id: StoreId::Gog, page_hosts: PAGES, picture_hosts: &["gog-statics.com", "gog.com"], browse, search: Some(search), tagged: Some(tagged), made_by: Some(made_by), prices: Some(prices), about };

/// The originals can be over 2 MB, so ask for the size GOG's own pages use.
fn small_picture(address: String) -> String {
    match address.rsplit_once('.') {
        Some((start, "png" | "jpg" | "webp")) => format!("{start}_product_tile_398_2x.webp"),
        _ => address,
    }
}

pub(super) fn gog_offer(item: &Value) -> Option<Offer> {
    let price = at(item, "/price/finalMoney");
    Some(Offer {
        store_id: text(item, "/id")?,
        name: text(item, "/title")?,
        pence: pence(at(price, "/amount"), at(price, "/currency"), Unit::Pounds)?,
        page: address_on(&text(item, "/storeLink")?, PAGES)?,
        picture: text(item, "/coverHorizontal").map(small_picture),
        tags: on_gog(item),
        makers: Makers { developers: names(list(item, "/developers")), publishers: names(list(item, "/publishers")) },
    })
}

fn offers(answer: &Value) -> Vec<Offer> {
    once(list(answer, "/products").iter().map(gog_offer))
}

fn browse(ask: Ask, page: u32) -> Result<Page> {
    popular(ask, "", page)
}

/// GOG can be asked for one feature, one genre and one tag together. When there are more, the last is the narrowest.
fn tagged(ask: Ask, tags: &[&Tag], page: u32) -> Result<Option<Page>> {
    let last = |names: fn(&Tag) -> String| tags.iter().map(|tag| names(tag)).rfind(|names| !names.is_empty());
    let feature = last(|tag| tag.gog.feature.into()).map(|name| format!("&features=in:{name}"));
    let genre = last(|tag| tag.gog.genre.into()).map(|name| format!("&genres=in:{name}"));
    let tag = last(|tag| if tag.gog.feature.is_empty() && tag.gog.genre.is_empty() { tag.gog.tags.join(",") } else { String::new() }).map(|names| format!("&tags=in:{names}"));
    let only: String = [feature, genre, tag].into_iter().flatten().collect();
    if only.is_empty() { Ok(None) } else { popular(ask, &only, page).map(Some) }
}

fn popular(ask: Ask, only: &str, page: u32) -> Result<Page> {
    let answer = ask(&format!("{CATALOGUE}&limit=48&page={}&productType=in:game&order=desc:trending{only}", page + 1))?;
    Ok(Page { offers: offers(&answer), more: number(at(&answer, "/pages")).is_some_and(|pages| pages > f64::from(page + 1)), ..Page::default() })
}

/// GOG is asked for names in its own short form, such as "a-maker-inc". Only some have the kind of company in them, so this asks for both.
fn made_by(ask: Ask, name: &str, page: u32) -> Result<Made> {
    let mut short = [same_name(name), same_maker(name)].map(|name| encoded(&name.replace(' ', "-"))).to_vec();
    short.dedup();
    let short = short.join(",");
    let (mut offers, mut more) = (Vec::new(), false);
    for role in ["developers", "publishers"] {
        let found = popular(ask, &format!("&{role}=in:{short}"), page)?;
        offers.extend(found.offers);
        more |= found.more;
    }
    Ok(Made { page: Page { offers: once(offers.into_iter().map(Some)), more, ..Page::default() }, about: None })
}

/// Some games are only sold as a pack, with their extras included.
fn search(ask: Ask, words: &str) -> Result<Vec<Offer>> {
    Ok(offers(&ask(&format!("{CATALOGUE}&limit=30&productType=in:game,pack&order=desc:score&query=like:{}", encoded(words)))?))
}

/// GOG gives each price as "105 GBP", in pence.
fn prices(ask: Ask, ids: &[String]) -> Result<Vec<Priced>> {
    let mut found = Vec::new();
    for some in ids.chunks(48) {
        let answer = ask(&format!("https://api.gog.com/products/prices?ids={}&countryCode=GB", encoded(&some.join(","))))?;
        let games = at(&answer, "/_embedded/items").as_array().ok_or(Error::Other("Nothing Aether could read."))?;
        found.extend(games.iter().filter_map(|item| {
            let id = at(item, "/_embedded/product/id");
            let in_pounds = list(item, "/_embedded/prices").iter().find(|price| at(price, "/currency/code") == "GBP")?;
            let amount = |kind: &str| {
                let price = text(in_pounds, kind)?;
                let (amount, currency) = price.split_once(' ')?;
                pence(&json!(amount), &json!(currency), Unit::Pence)
            };
            Some(Priced { store_id: id.as_str().map(str::to_owned).or_else(|| id.as_u64().map(|id| id.to_string()))?, pence: amount("/finalPrice")?, was: amount("/basePrice") })
        }));
    }
    Ok(found)
}

fn about(ask: Ask, store_id: &str) -> Result<About> {
    let game = ask(&format!("https://api.gog.com/v2/games/{}?locale=en-US", encoded(store_id)))?;
    // Only the day counts. The rest is midnight in Poland, which is still the day before in the UK.
    let day = text(&game, "/_embedded/product/globalReleaseDate").and_then(|date| date.get(..10).map(str::to_owned));
    let screenshots = names(list(&game, "/_embedded/screenshots").iter().map(|one| at(one, "/_links/self/href")));
    Ok(About {
        description: plain(text(&game, "/overview").as_deref()).or_else(|| plain(text(&game, "/description").as_deref())),
        developers: names(list(&game, "/_embedded/developers").iter().map(|one| at(one, "/name"))),
        publishers: names([at(&game, "/_embedded/publisher/name")]),
        released: released(&json!(day)),
        reviews: None,
        hero: text(&game, "/_links/galaxyBackgroundImage/href").or_else(|| text(&game, "/_links/backgroundImage/href")),
        screenshots: screenshots.iter().map(|address| address.replacen("{formatter}", "product_card_screenshot_748", 1)).collect(),
    })
}
