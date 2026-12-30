use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use crate::{Error, Result};
use crate::json::{at, list, number, text, whole};
use crate::makers::{Makers, same_maker};
use crate::shared::{Reviews, StoreId};
use crate::shop::feed::{About, AboutMaker, Ask, Made, Offer, Page, Priced, StoreFeed, Unit, encoded, names, once, pence, plain, released};
use crate::shop::tags::{Tag, on_steam};

const PICTURES: &str = "https://shared.akamai.steamstatic.com/store_item_assets/";
const PAGE: u32 = 50;
/// Steam's own marks for adults-only and mostly sexual games. Its store hides these from anyone signed out, so Aether does too.
const ADULT: [f64; 2] = [3.0, 4.0];

/// The unofficial addresses Steam's own store pages use. No sign-in or key.
pub const FEED: StoreFeed = StoreFeed {
    id: StoreId::Steam,
    page_hosts: &["store.steampowered.com"],
    picture_hosts: &["steamstatic.com"],
    browse,
    search: Some(search),
    tagged: Some(tagged),
    made_by: Some(made_by),
    prices: Some(prices),
    about,
};

pub(super) fn uk() -> Value {
    json!({ "language": "english", "country_code": "GB" })
}

pub(super) fn address(service: &str, input: &Value) -> String {
    format!("https://api.steampowered.com/{service}/v1/?input_json={}", encoded(&input.to_string()))
}

/// The address of one of a game's pictures. Steam gives the folder and the name apart.
fn picture(item: &Value, kind: &str) -> Option<String> {
    let folder = text(item, "/assets/asset_url_format")?;
    Some(format!("{PICTURES}{}", folder.replacen("${FILENAME}", &text(item, kind)?, 1)))
}

pub(super) fn steam_offer(item: &Value) -> Option<Offer> {
    /// Steam lists its own hardware and soundtracks alongside games without marking them, so only the names tell them apart.
    static NOT_A_GAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^Steam (Machine|Frame|Controller|Deck)\b|\bSoundtrack$").unwrap());

    let id = whole(at(item, "/appid")).filter(|id| *id > 0)?;
    let name = text(item, "/name").filter(|name| !NOT_A_GAME.is_match(name))?;
    let adult = list(item, "/content_descriptorids").iter().any(|mark| number(mark).is_some_and(|mark| ADULT.contains(&mark)));
    if whole(at(item, "/type")) != Some(0) || adult {
        return None;
    }
    let sale = at(item, "/best_purchase_option");
    let pence = if sale.is_null() {
        (at(item, "/is_free") == &Value::Bool(true)).then_some(0)
    } else {
        // There is no currency on its own, only a price already written out.
        let in_pounds = text(sale, "/formatted_final_price").is_some_and(|price| price.starts_with('£'));
        pence(at(sale, "/final_price_in_cents"), &json!(in_pounds.then_some("GBP")), Unit::Pence)
    }?;
    Some(Offer {
        store_id: id.to_string(),
        name,
        pence,
        page: format!("https://store.steampowered.com/app/{id}/"),
        picture: picture(item, "/assets/header"),
        tags: on_steam(item),
        makers: makers(item),
    })
}

fn makers(item: &Value) -> Makers {
    let people = |kind: &str| names(list(item, kind).iter().map(|one| at(one, "/name")));
    Makers { developers: people("/basic_info/developers"), publishers: people("/basic_info/publishers") }
}

fn offers(answer: &Value) -> Vec<Offer> {
    once(list(answer, "/response/store_items").iter().map(steam_offer))
}

/// What to send back about each game in a list. 20 is as many tags as Steam gives.
fn wanted() -> Value {
    json!({ "include_assets": true, "include_tag_count": 20, "include_basic_info": true })
}

fn browse(ask: Ask, page: u32) -> Result<Page> {
    popular(ask, &[], page)
}

/// Steam gives games that have at least one number from every group.
fn tagged(ask: Ask, tags: &[&Tag], page: u32) -> Result<Option<Page>> {
    popular(ask, tags, page).map(Some)
}

fn popular(ask: Ask, tags: &[&Tag], page: u32) -> Result<Page> {
    let mut filters = json!({ "released_only": true, "type_filters": { "include_games": true } });
    if !tags.is_empty() {
        filters["tagids_must_match"] = tags.iter().map(|tag| json!({ "tagids": tag.steam })).collect();
    }
    let start = page * PAGE;
    let answer = ask(&address(
        "IStoreQueryService/Query",
        &json!({
            // 11 is Steam's own order of popularity.
            "query": { "start": start, "count": PAGE, "sort": 11, "filters": filters },
            "context": uk(),
            "data_request": wanted(),
        }),
    ))?;
    let total = number(at(&answer, "/response/metadata/total_matching_records"));
    Ok(Page { offers: offers(&answer), more: total.is_some_and(|total| total > f64::from(start + PAGE)), ..Page::default() })
}

fn search(ask: Ask, words: &str) -> Result<Vec<Offer>> {
    let found = ask(&format!("https://store.steampowered.com/api/storesearch/?term={}&cc=gb&l=english", encoded(words)))?;
    let ids: Vec<u64> = list(&found, "/items").iter().filter_map(|item| whole(at(item, "/id"))).collect();
    Ok(offers(&items(ask, &ids)?))
}

/// Steam answers for every game asked about, even one it no longer sells.
fn prices(ask: Ask, ids: &[String]) -> Result<Vec<Priced>> {
    let mut found = Vec::new();
    for some in ids.chunks(PAGE as usize) {
        let numbers: Vec<u64> = some.iter().filter_map(|id| id.parse().ok()).collect();
        let answer = items(ask, &numbers)?;
        let games = at(&answer, "/response/store_items").as_array().ok_or(Error::Other("Nothing Aether could read."))?;
        found.extend(games.iter().filter_map(|item| {
            let Offer { store_id, pence: now, .. } = steam_offer(item)?;
            // It's in the same money as the price now, which has been checked.
            let was = pence(at(item, "/best_purchase_option/original_price_in_cents"), &json!("GBP"), Unit::Pence);
            Some(Priced { store_id, pence: now, was })
        }));
    }
    Ok(found)
}

fn items(ask: Ask, ids: &[u64]) -> Result<Value> {
    if ids.is_empty() {
        return Ok(Value::Null);
    }
    let ids: Vec<Value> = ids.iter().map(|id| json!({ "appid": id })).collect();
    ask(&address("IStoreBrowseService/GetItems", &json!({ "ids": ids, "context": uk(), "data_request": wanted() })))
}

/// Steam's own search is the only way to ask by maker. It answers with part of a page, which has each game's number in it.
fn made_by(ask: Ask, name: &str, page: u32) -> Result<Made> {
    static APP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"data-ds-appid="(\d{1,10})""#).unwrap());
    let start = page * PAGE;
    let (mut ids, mut more) = (Vec::new(), false);
    for role in ["developer", "publisher"] {
        // 998 is Steam's number for games, which leaves out their extras.
        let found = ask(&format!("https://store.steampowered.com/search/results/?{role}={}&category1=998&cc=gb&l=english&infinite=1&json=1&start={start}&count={PAGE}", encoded(name)))?;
        let rows = at(&found, "/results_html").as_str().ok_or(Error::Other("Nothing Aether could read."))?;
        for id in APP.captures_iter(rows).filter_map(|row| row[1].parse().ok()) {
            if !ids.contains(&id) {
                ids.push(id);
            }
        }
        more |= number(at(&found, "/total_count")).is_some_and(|total| total > f64::from(start + PAGE));
    }
    let answer = items(ask, &ids)?;
    let about = if page == 0 { about_maker(ask, name, &answer) } else { None };
    Ok(Made { page: Page { offers: offers(&answer), more, ..Page::default() }, about })
}

/// Only makers with a page of their own on Steam have a number, which is next to their name on each of their games.
fn about_maker(ask: Ask, name: &str, games: &Value) -> Option<AboutMaker> {
    let maker = same_maker(name);
    let people = list(games, "/response/store_items").iter().flat_map(|item| list(item, "/basic_info/developers").iter().chain(list(item, "/basic_info/publishers")));
    let number = people.filter(|one| text(one, "/name").is_some_and(|name| same_maker(&name) == maker)).find_map(|one| whole(at(one, "/creator_clan_account_id")).filter(|id| *id > 0))?;
    let page = ask(&format!("https://store.steampowered.com/curator/{number}/ajaxgetcreatorhomeinfo")).ok()?;
    if at(&page, "/hidden") == &Value::Bool(true) {
        return None;
    }
    Some(AboutMaker { description: plain(text(&page, "/tag_line_localized").as_deref()), picture: text(&page, "/avatar_url_full_size") })
}

fn about(ask: Ask, store_id: &str) -> Result<About> {
    let answer = ask(&address(
        "IStoreBrowseService/GetItems",
        &json!({
            "ids": [{ "appid": store_id.parse::<u32>().unwrap_or(0) }],
            "context": uk(),
            "data_request": { "include_assets": true, "include_basic_info": true, "include_full_description": true, "include_release": true, "include_reviews": true, "include_screenshots": true },
        }),
    ))?;
    let item = at(&answer, "/response/store_items/0");
    let Makers { developers, publishers } = makers(item);
    let parts: Vec<String> = ["/basic_info/short_description", "/full_description_bbcode"].iter().filter_map(|part| plain(text(item, part).as_deref())).collect();
    let summary = at(item, "/reviews/summary_filtered");
    let percent = at(summary, "/percent_positive").as_f64().filter(|percent| (0.0..=100.0).contains(percent));
    let count = at(summary, "/review_count").as_f64().filter(|count| *count > 0.0);
    // The other list is marked as not for all ages. The originals are large, so ask for a smaller size Steam's own pages use.
    let screenshots = names(list(item, "/screenshots/all_ages_screenshots").iter().map(|one| at(one, "/filename")));
    let smaller = |file: &String| {
        let (name, rest) = file.split_at(file.find('?').unwrap_or(file.len()));
        format!("{PICTURES}{}{rest}", name.strip_suffix(".jpg").map_or_else(|| name.to_owned(), |name| format!("{name}.600x338.jpg")))
    };
    Ok(About {
        description: Some(parts.join("\n\n")).filter(|words| !words.is_empty()),
        developers,
        publishers,
        released: released(at(item, "/release/steam_release_date")),
        reviews: percent.zip(count).map(|(percent, count)| Reviews { percent, count }),
        hero: picture(item, "/assets/library_hero"),
        screenshots: screenshots.iter().map(smaller).collect(),
    })
}
