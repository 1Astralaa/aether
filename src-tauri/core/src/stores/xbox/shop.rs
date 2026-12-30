use serde_json::Value;

use crate::{Error, Result};
use crate::json::{at, list, text};
use crate::makers::Makers;
use crate::shared::StoreId;
use crate::shop::feed::{About, Ask, Made, Offer, Page, Priced, StoreFeed, Unit, encoded, names, once, pence, plain, released};
use crate::shop::tags::{Tag, on_xbox};

const CATALOGUE: &str = "https://displaycatalog.mp.microsoft.com/v7.0";
const UK: &str = "market=GB&languages=en-GB";
pub(super) const PAGE: u32 = 25;

/// The unofficial catalogue behind Microsoft's store pages. No sign-in or key. Its list stops after about 2,000 games.
pub const FEED: StoreFeed = StoreFeed { id: StoreId::Xbox, page_hosts: &["www.xbox.com"], picture_hosts: &["s-microsoft.com"], browse, search: Some(search), tagged: Some(tagged), made_by: Some(made_by), prices: Some(prices), about };

fn is_id(id: &str) -> bool {
    id.len() == 12 && id.bytes().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
}

pub(super) struct PcSale {
    pub pence: u32,
    /// The usual price, or None if it isn't known.
    pub was: Option<u32>,
    /// When this price stops, as the store writes it.
    pub ends: Value,
}

/// The cheapest way to buy the full game on a PC. Leaves out trials, Game Pass and console-only copies.
pub(super) fn pc_sale(product: &Value) -> Option<PcSale> {
    let full = list(product, "/DisplaySkuAvailabilities").iter().filter(|sku| at(sku, "/Sku/SkuType") == "full").flat_map(|sku| list(sku, "/Availabilities"));
    let sales = full.filter(|sale| {
        list(sale, "/Actions").iter().any(|action| action == "Purchase")
            // One that needs a membership isn't a price everyone can pay.
            && at(sale, "/Remediations").is_null()
            && list(sale, "/Conditions/ClientConditions/AllowedPlatforms").iter().any(|platform| at(platform, "/PlatformName") == "Windows.Desktop")
    });
    sales
        .filter_map(|sale| {
            let price = at(sale, "/OrderManagementData/Price");
            let pounds = |kind: &str| pence(at(price, kind), at(price, "/CurrencyCode"), Unit::Pounds);
            Some(PcSale { pence: pounds("/ListPrice")?, was: pounds("/MSRP"), ends: at(sale, "/Conditions/EndDate").clone() })
        })
        .min_by_key(|sale| sale.pence)
}

pub(super) fn xbox_offer(product: &Value) -> Option<Offer> {
    // Anything else is an extra for a game, such as a car or a costume.
    if at(product, "/ProductKind") != "Game" {
        return None;
    }
    let id = text(product, "/ProductId").filter(|id| is_id(id))?;
    let about = at(product, "/LocalizedProperties/0");
    let pictures = list(about, "/Images");
    let wide = ["TitledHeroArt", "SuperHeroArt", "BoxArt"].iter().find_map(|kind| pictures.iter().find(|picture| at(picture, "/ImagePurpose") == kind));
    Some(Offer {
        name: text(about, "/ProductTitle")?,
        pence: pc_sale(product)?.pence,
        page: format!("https://www.xbox.com/en-GB/games/store/game/{id}"),
        // The originals are several thousand dots wide, so ask for a small one.
        picture: wide.and_then(|picture| text(picture, "/Uri")).map(|address| format!("{address}?w=460&h=259&mode=scale&format=jpg")),
        store_id: id,
        tags: on_xbox(product),
        makers: makers(about),
    })
}

fn makers(about: &Value) -> Makers {
    Makers { developers: names([at(about, "/DeveloperName")]), publishers: names([at(about, "/PublisherName")]) }
}

pub(super) struct Products {
    pub products: Vec<Value>,
    pub more: bool,
}

/// The list only has names, so prices need a second request.
pub(super) fn find_products(ask: Ask, query: &str) -> Result<Products> {
    let found = ask(&format!("{CATALOGUE}/productFamilies/Games/products?{UK}&platformdependencyname=windows.desktop&$top={PAGE}&{query}"))?;
    let ids: Vec<&str> = list(&found, "/ProductIds").iter().filter_map(Value::as_str).filter(|id| is_id(id)).take(PAGE as usize).collect();
    let products = if ids.is_empty() { Vec::new() } else { list(&ask(&format!("{CATALOGUE}/products?{UK}&bigIds={}", ids.join(",")))?, "/Products").to_vec() };
    Ok(Products { products, more: at(&found, "/HasMorePages") == &Value::Bool(true) })
}

fn find(ask: Ask, query: &str) -> Result<Page> {
    let Products { products, more } = find_products(ask, query)?;
    Ok(Page { offers: once(products.iter().map(xbox_offer)), more, ..Page::default() })
}

fn browse(ask: Ask, page: u32) -> Result<Page> {
    find(ask, &format!("$skip={}", page * PAGE))
}

/// Microsoft can only be asked for one broad type of game.
fn tagged(ask: Ask, tags: &[&Tag], page: u32) -> Result<Option<Page>> {
    let Some(kind) = tags.iter().map(|tag| tag.xbox).rfind(|kind| !kind.is_empty()) else { return Ok(None) };
    find(ask, &format!("$skip={}&category={}", page * PAGE, encoded(kind))).map(Some)
}

fn search(ask: Ask, words: &str) -> Result<Vec<Offer>> {
    Ok(find(ask, &format!("query={}", encoded(words)))?.offers)
}

/// Microsoft can't be asked by maker. A search for the name finds some of their games among many others, so only the first page is worth it.
fn made_by(ask: Ask, name: &str, page: u32) -> Result<Made> {
    let offers = if page == 0 { search(ask, name)? } else { Vec::new() };
    Ok(Made { page: Page { offers, more: false, ..Page::default() }, about: None })
}

fn prices(ask: Ask, ids: &[String]) -> Result<Vec<Priced>> {
    let mut found = Vec::new();
    let ids: Vec<&str> = ids.iter().map(String::as_str).filter(|id| is_id(id)).collect();
    for some in ids.chunks(PAGE as usize) {
        let answer = ask(&format!("{CATALOGUE}/products?{UK}&bigIds={}", some.join(",")))?;
        let games = at(&answer, "/Products").as_array().ok_or(Error::Other("Nothing Aether could read."))?;
        found.extend(games.iter().filter_map(|product| {
            let PcSale { pence, was, .. } = pc_sale(product)?;
            Some(Priced { store_id: text(product, "/ProductId")?, pence, was })
        }));
    }
    Ok(found)
}

fn about(ask: Ask, store_id: &str) -> Result<About> {
    let answer = ask(&format!("{CATALOGUE}/products?{UK}&bigIds={}", encoded(store_id)))?;
    let product = at(&answer, "/Products/0");
    let about = at(product, "/LocalizedProperties/0");
    let pictures = |kind: &str, size: &str| -> Vec<String> {
        let found = names(list(about, "/Images").iter().filter(|picture| at(picture, "/ImagePurpose") == kind).map(|picture| at(picture, "/Uri")));
        found.iter().map(|address| format!("{address}?{size}&mode=scale&format=jpg")).collect()
    };
    let Makers { developers, publishers } = makers(about);
    Ok(About {
        description: plain(text(about, "/ProductDescription").as_deref()).or_else(|| plain(text(about, "/ShortDescription").as_deref())),
        developers,
        publishers,
        released: released(at(product, "/MarketProperties/0/OriginalReleaseDate")),
        reviews: None,
        hero: ["SuperHeroArt", "TitledHeroArt"].iter().find_map(|kind| pictures(kind, "w=1600&h=900").into_iter().next()),
        screenshots: pictures("Screenshot", "w=600&h=338"),
    })
}
