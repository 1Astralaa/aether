mod common;

use std::sync::Arc;

use aether_core::Result;
use aether_core::database::Database;
use aether_core::library::ART;
use aether_core::net::{Answer, NetworkGate};
use aether_core::news::{KEEP_NEWS_FOR, News, TOO_OLD};
use aether_core::shared::{StoreId, StoreNews};
use aether_core::shop::pictures::Pictures;
use aether_core::stores::NEWS;
use common::{Internet, LOST, Opened, PICTURE, TestClock, bytes, json, status};
use serde_json::{Value, json as value};
use tempfile::TempDir;
use url::Url;

// Made-up answers in the layout each store uses. None of these games or sales are real.

const ENDS: &str = "2027-01-04T18:00:00.000Z";
const JUST_BEFORE: &str = "2027-01-04T17:59:00Z";

fn with(mut item: Value, over: Value) -> Value {
    item.as_object_mut().unwrap().extend(over.as_object().unwrap().clone());
    item
}

fn steam_item(id: u32, name: &str, now: u32, was: u32, price: Value) -> Value {
    let option = value!({
        "final_price_in_cents": now.to_string(), "original_price_in_cents": was.to_string(), "formatted_final_price": format!("£{}", now / 100),
        "active_discounts": [{ "discount_end_date": 1799085600 }],
    });
    value!({
        "appid": id, "type": 0, "name": name, "best_purchase_option": with(option, price),
        "assets": { "asset_url_format": format!("steam/apps/{id}/${{FILENAME}}?t=1"), "header": "header.jpg" },
    })
}

fn steam_answer(items: Value) -> Value {
    value!({ "response": { "metadata": { "total_matching_records": 1234 }, "store_items": items } })
}

fn steam_items() -> Value {
    value!([
        steam_item(11, "Half Price", 1000, 2000, value!({})),
        steam_item(12, "Not really less", 2000, 2000, value!({})),
        steam_item(13, "Not a discount", 1000, 2000, value!({ "price_cannot_be_displayed_as_discount": true })),
        steam_item(14, "In dollars", 1000, 2000, value!({ "formatted_final_price": "$10" })),
        with(steam_item(15, "Adults only", 1000, 2000, value!({})), value!({ "content_descriptorids": [3] })),
        steam_item(16, "No end", 500, 2000, value!({ "active_discounts": [] })),
        null,
    ])
}

fn front(words: &str) -> String {
    format!(
        "<html><head><meta property=\"og:description\" content=\"{words}\">\n<meta property=\"og:image\" content=\"https://shared.fastly.steamstatic.com/sale.jpg?t=1\"></head></html>"
    )
}

fn epic_item(id: &str, now: u32, was: u32, over: Value) -> Value {
    let offer = value!({
        "id": id, "title": format!("Epic {id}"), "offerType": "BASE_GAME", "productSlug": format!("epic-{id}/home"),
        "price": { "totalPrice": { "discountPrice": now, "originalPrice": was, "currencyCode": "GBP" }, "lineOffers": [{ "appliedRules": [{ "endDate": ENDS }] }] },
        "keyImages": [{ "type": "OfferImageWide", "url": "https://evil.example/x.jpg" }],
    });
    value!({ "offer": with(offer, over) })
}

fn epic_front() -> Value {
    let one = || epic_item("one", 500, 2000, value!({}));
    value!({ "data": { "Storefront": { "storefrontModulesPaginated": { "modules": [
        { "id": "something-else", "offers": [epic_item("other", 1, 2, value!({}))] },
        { "id": "games-on-sale", "offers": [one(), one(), epic_item("costume", 1, 2, value!({ "offerType": "ADD_ON" })), epic_item("full", 2000, 2000, value!({})), { "offer": null }] },
    ] } } } })
}

fn epic_free(title: &str) -> Value {
    value!({ "data": { "Catalog": { "searchStore": { "elements": [{ "title": "A free game" }, { "title": title }] } } } })
}

fn gog_answer() -> Value {
    let item = |id: &str, title: &str, page: &str, now: &str, was: &str| value!({ "id": id, "title": title, "storeLink": page, "price": { "finalMoney": { "amount": now, "currency": "GBP" }, "baseMoney": { "amount": was, "currency": "GBP" } } });
    value!({ "productCount": 567, "products": [
        item("21", "Old Game", "https://www.gog.com/en/game/old", "3.95", "7.89"),
        item("22", "Wrong site", "https://elsewhere.example/", "1", "2"),
    ] })
}

fn xbox_answer() -> Value {
    let product = |id: &str, now: f64, was: f64, ends: &str| {
        value!({
            "ProductId": id, "ProductKind": "Game", "LocalizedProperties": [{ "ProductTitle": format!("Xbox {id}") }],
            "DisplaySkuAvailabilities": [{ "Sku": { "SkuType": "full" }, "Availabilities": [{
                "Actions": ["Purchase"],
                "Conditions": { "EndDate": ends, "ClientConditions": { "AllowedPlatforms": [{ "PlatformName": "Windows.Desktop" }] } },
                "OrderManagementData": { "Price": { "ListPrice": now, "MSRP": was, "CurrencyCode": "GBP" } },
            }] }],
        })
    };
    value!({ "Products": [product("ABCDEFGH1234", 7.49, 49.99, ENDS), product("ABCDEFGH5678", 5.0, 5.0, ENDS), product("ABCDEFGH9012", 1.0, 2.0, "9998-12-30T00:00:00.0000000Z")] })
}

fn answer(url: &Url) -> Result<Answer> {
    match (url.host_str().unwrap(), url.path()) {
        ("store.steampowered.com", _) => bytes(front("The Steam Winter Sale is on now — find great deals on thousands of games!")),
        ("api.steampowered.com", _) => json(steam_answer(steam_items())),
        ("catalog.gog.com", _) => json(gog_answer()),
        (_, "/storefrontLayout") => json(epic_front()),
        (_, "/freeGamesPromotions") => json(epic_free("Mystery Game 10 - Holiday Sale 2026")),
        (_, path) if path.contains("productFamilies") => json(value!({ "ProductIds": ["ABCDEFGH1234"], "HasMorePages": true })),
        ("displaycatalog.mp.microsoft.com", _) => json(xbox_answer()),
        _ => bytes(PICTURE),
    }
}

struct Setup {
    _folder: TempDir,
    db: Database,
    internet: Internet,
    gate: Arc<NetworkGate>,
    opened: Opened,
    clock: TestClock,
    news: News,
}

fn set_up_with(reply: impl FnMut(&Url) -> Result<Answer> + Send + 'static) -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let db = Database::in_memory().unwrap();
    let internet = Internet::new(reply);
    let (_, gate) = internet.gate(&db);
    let (opened, clock) = (Opened::default(), TestClock::at("2026-12-24T12:00:00Z"));
    let pictures = Pictures::new("news", folder.path().join("pictures"), Arc::clone(&gate));
    let news = News::new(db.clone(), Arc::clone(&gate), &NEWS, pictures, opened.open(), clock.clock());
    Setup { _folder: folder, db, internet, gate, opened, clock, news }
}

fn from(all: &[StoreNews], store: StoreId) -> &StoreNews {
    all.iter().find(|one| one.store == store).unwrap()
}

type Short<'a> = (&'a str, u32, u32, Option<&'a str>);

fn short(all: &[StoreNews], store: StoreId) -> Vec<Short<'_>> {
    from(all, store).games.iter().map(|game| (game.name.as_str(), game.pence, game.was, game.ends.as_deref())).collect()
}

#[test]
fn makes_no_request_while_offline() {
    let setup = set_up_with(answer);
    setup.gate.set_online(false);
    let all = setup.news.load(true);
    assert_eq!(setup.internet.count(), 0);
    assert_eq!(all.iter().map(|one| one.store).collect::<Vec<_>>(), [StoreId::Steam, StoreId::Epic, StoreId::Gog, StoreId::Xbox]);
    assert!(all.iter().all(|one| one.checked_at.is_none() && one.games.is_empty() && !one.failed));
}

#[test]
fn stops_partway_without_blaming_the_stores_when_aether_goes_offline() {
    let setup = set_up_with(answer);
    let gate = Arc::clone(&setup.gate);
    setup.internet.reply(move |_| {
        gate.set_online(false);
        Err(LOST)
    });
    assert!(setup.news.load(true).iter().all(|one| !one.failed));
}

#[test]
fn reads_each_store_and_leaves_out_anything_that_isnt_really_a_lower_price_in_pounds() {
    let all = set_up_with(answer).news.load(false);
    let head = |store| (from(&all, store).name.as_deref(), from(&all, store).count);
    assert_eq!(head(StoreId::Steam), (Some("Steam Winter Sale"), Some(1234)));
    assert_eq!(short(&all, StoreId::Steam), [("Half Price", 1000, 2000, Some(ENDS)), ("No end", 500, 2000, None)]);
    assert_eq!(head(StoreId::Epic), (Some("Holiday Sale 2026"), None));
    assert_eq!(short(&all, StoreId::Epic), [("Epic one", 500, 2000, Some(ENDS))]);
    // Its picture was on a site that isn't Epic's.
    assert_eq!(from(&all, StoreId::Epic).games[0].cover, None);
    assert_eq!(head(StoreId::Gog), (None, Some(567)));
    assert_eq!(short(&all, StoreId::Gog), [("Old Game", 395, 789, None)]);
    assert_eq!(short(&all, StoreId::Xbox), [("Xbox ABCDEFGH1234", 749, 4999, Some(ENDS)), ("Xbox ABCDEFGH9012", 100, 200, None)]);
}

#[test]
fn only_names_a_sale_in_the_stores_own_words() {
    for words in [
        "Steam is the ultimate destination for playing games.",
        "The Steam Winter Sale starts soon",
        "The Steam &lt;b&gt;Big&lt;/b&gt; Sale is on now",
        "The Steam Winter Sale is on nowhere",
    ] {
        let setup = set_up_with(move |url| match url.path() {
            _ if url.host_str() == Some("store.steampowered.com") => bytes(front(words)),
            "/freeGamesPromotions" => json(epic_free("The Garage Sale 2026")),
            _ => answer(url),
        });
        let all = setup.news.load(false);
        let steam = from(&all, StoreId::Steam);
        assert_eq!((&steam.name, &steam.banner, steam.count), (&None, &None, Some(1234)), "{words}");
        assert_eq!(from(&all, StoreId::Epic).name, None);
    }
}

#[test]
fn keeps_the_prices_when_only_the_name_cant_be_read() {
    let all = set_up_with(|url| if url.host_str() == Some("store.steampowered.com") || url.path() == "/freeGamesPromotions" { status(500) } else { answer(url) }).news.load(false);
    let steam = from(&all, StoreId::Steam);
    assert_eq!((&steam.name, steam.count, steam.failed), (&None, Some(1234), false));
    assert_eq!(from(&all, StoreId::Epic).games.len(), 1);
}

#[test]
fn says_which_store_failed_and_still_shows_the_others() {
    let all = set_up_with(|url| if url.host_str() == Some("catalog.gog.com") { json(value!({ "changed": true })) } else { answer(url) }).news.load(false);
    assert_eq!(all.iter().filter(|one| one.failed).map(|one| one.store).collect::<Vec<_>>(), [StoreId::Gog]);
    assert_eq!(from(&all, StoreId::Steam).games.len(), 2);
}

#[test]
fn asks_again_only_after_a_few_hours_unless_told_to() {
    let setup = set_up_with(answer);
    setup.news.load(false);
    setup.internet.forget();
    setup.clock.forward(KEEP_NEWS_FOR - 1);
    setup.news.load(false);
    assert_eq!(setup.internet.count(), 0);
    setup.clock.forward(1);
    setup.news.load(false);
    assert!(setup.internet.count() > 0);
}

#[test]
fn drops_prices_that_have_ended_and_the_sales_name_once_they_all_have() {
    let only = || value!([steam_item(11, "Half Price", 1000, 2000, value!({}))]);
    let setup = set_up_with(move |url| if url.host_str() == Some("api.steampowered.com") { json(steam_answer(only())) } else { answer(url) });
    setup.clock.set(JUST_BEFORE);
    setup.news.load(false);
    setup.gate.set_online(false);
    let all = setup.news.get();
    assert_eq!((from(&all, StoreId::Steam).name.as_deref(), from(&all, StoreId::Steam).games.len()), (Some("Steam Winter Sale"), 1));
    setup.clock.set(ENDS);
    let all = setup.news.get();
    let steam = from(&all, StoreId::Steam);
    assert_eq!((&steam.name, &steam.banner, steam.count, steam.games.len()), (&None, &None, None, 0));
}

#[test]
fn asks_straight_away_when_a_sale_has_ended_since_the_last_check() {
    let setup = set_up_with(answer);
    setup.clock.set(JUST_BEFORE);
    setup.news.load(false);
    setup.internet.forget();
    setup.clock.forward(120_000);
    setup.news.load(false);
    assert!(setup.internet.asked().iter().any(|address| address.contains("/storefrontLayout")));
}

#[test]
fn shows_nothing_from_days_ago_because_it_cant_know_what_is_on_now() {
    let setup = set_up_with(answer);
    setup.news.load(false);
    setup.gate.set_online(false);
    setup.clock.forward(TOO_OLD - 1);
    assert_eq!(from(&setup.news.get(), StoreId::Gog).games.len(), 1);
    setup.clock.forward(1);
    let all = setup.news.get();
    let gog = from(&all, StoreId::Gog);
    assert_eq!((&gog.checked_at, gog.count, gog.games.len()), (&None, None, 0));
}

#[test]
fn downloads_a_picture_once_only_when_it_is_shown() {
    let setup = set_up_with(answer);
    let banner = from(&setup.news.load(false), StoreId::Steam).banner.clone().unwrap();
    assert!(!setup.internet.asked().iter().any(|address| address.contains("steamstatic.com")));
    assert!(setup.news.pictures().file(&banner).unwrap().exists());
    setup.internet.forget();
    setup.news.pictures().file(&banner);
    assert_eq!(setup.internet.count(), 0);
    for bad in [format!("{ART}news/../../secret"), banner.replace("/news/", "/shop/"), "nonsense".into()] {
        assert_eq!(setup.news.pictures().file(&bad), None);
    }
}

#[test]
fn only_opens_pages_the_store_itself_listed() {
    let setup = set_up_with(answer);
    setup.news.load(false);
    assert!(setup.news.open_game(StoreId::Steam, "11").ok && !setup.news.open_game(StoreId::Gog, "11").ok);
    assert!(setup.news.open_sale(StoreId::Steam).ok);
    setup.db.with(|db| db.execute("UPDATE news SET value = replace(value, 'https://www.gog.com/', 'https://elsewhere.example/')", [])).unwrap();
    assert!(!setup.news.open_game(StoreId::Gog, "21").ok);
    assert_eq!(setup.opened.list(), ["https://store.steampowered.com/app/11/", "https://store.steampowered.com/specials"]);
}
