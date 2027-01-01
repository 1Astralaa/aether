mod common;

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

use aether_core::Result;
use aether_core::database::Database;
use aether_core::library::ART;
use aether_core::makers::Makers;
use aether_core::net::{Answer, NetworkGate};
use aether_core::shared::{GameKind, LibraryGame, Reviews, StoreGame, StoreId, StorePage, StorePrice};
use aether_core::shop::pictures::Pictures;
use aether_core::shop::tags::{Tag, find};
use aether_core::shop::{KEEP_ABOUT_FOR, KEEP_FOR, Shop};
use aether_core::stores::FEEDS;
use common::{Internet, LOST, Opened, PICTURE, TestClock, bytes, json, status};
use serde_json::{Value, json as value};
use tempfile::TempDir;
use url::Url;

// Made-up answers in the layout each store uses. None of these games are real.

fn with(mut item: Value, over: Value) -> Value {
    item.as_object_mut().unwrap().extend(over.as_object().unwrap().clone());
    item
}

fn steam_item(id: u32, name: &str, pence: u32) -> Value {
    value!({
        "appid": id, "type": 0, "name": name,
        "best_purchase_option": { "final_price_in_cents": pence.to_string(), "formatted_final_price": format!("£{}", f64::from(pence) / 100.0) },
        "assets": { "asset_url_format": format!("steam/apps/{id}/${{FILENAME}}?t=1"), "header": "abc/header.jpg" },
    })
}

fn steam_answer() -> Value {
    value!({ "response": { "metadata": { "total_matching_records": 120 }, "store_items": [
        steam_item(11, "Test Game: One™", 1999),
        with(steam_item(12, "An extra", 100), value!({ "type": 4 })),
        with(steam_item(13, "In dollars", 100), value!({ "best_purchase_option": { "final_price_in_cents": "100", "formatted_final_price": "$1.00" } })),
        with(steam_item(14, "Bad id", 100), value!({ "appid": "14" })),
        with(steam_item(15, "No price", 100), value!({ "best_purchase_option": null })),
        steam_item(16, "Steam Machine", 87900),
        with(steam_item(17, "Adults only", 100), value!({ "content_descriptorids": [3] })),
        with(steam_item(18, "Costs Nothing", 100), value!({ "best_purchase_option": null, "is_free": true })),
        null,
    ] } })
}

fn gog_item(id: &str, title: &str) -> Value {
    value!({ "id": id, "title": title, "storeLink": "https://www.gog.com/en/game/one", "coverHorizontal": "https://images.gog-statics.com/21.jpg", "price": { "finalMoney": { "amount": "14.99", "currency": "GBP" } } })
}

fn gog_answer() -> Value {
    value!({ "pages": 1, "products": [
        gog_item("21", "Test Game One"),
        with(gog_item("22", "Not out yet"), value!({ "price": null })),
        with(gog_item("23", "Wrong site"), value!({ "storeLink": "https://elsewhere.example/" })),
    ] })
}

fn epic_answer() -> Value {
    let free = value!({ "totalPrice": { "discountPrice": 0, "currencyCode": "GBP" } });
    value!({ "data": { "Catalog": { "searchStore": { "elements": [
        { "id": "e1", "title": "Free Thing", "productSlug": "free-thing/home", "price": free, "keyImages": [{ "type": "OfferImageWide", "url": "https://evil.example/x.jpg" }] },
        { "id": "e2", "title": "No page", "productSlug": "../../x", "price": free },
    ] } } } })
}

fn xbox_answer() -> Value {
    let on = |system: &str| value!({ "ClientConditions": { "AllowedPlatforms": [{ "PlatformName": system }] } });
    let sale = |price: f64, over: Value| {
        with(value!({ "Actions": ["Purchase"], "Conditions": on("Windows.Desktop"), "OrderManagementData": { "Price": { "ListPrice": price, "CurrencyCode": "GBP" } } }), over)
    };
    value!({ "Products": [
        {
            "ProductId": "ABCDEFGH1234", "ProductKind": "Game",
            "LocalizedProperties": [{ "ProductTitle": "Test game one", "Images": [{ "ImagePurpose": "SuperHeroArt", "Uri": "//store-images.s-microsoft.com/image/1" }] }],
            "DisplaySkuAvailabilities": [
                { "Sku": { "SkuType": "trial" }, "Availabilities": [sale(0.0, value!({}))] },
                { "Sku": { "SkuType": "full" }, "Availabilities": [
                    sale(24.99, value!({})), sale(5.0, value!({ "Remediations": [{}] })), sale(0.0, value!({ "Actions": ["License"] })), sale(9.0, value!({ "Conditions": on("Windows.Xbox") })),
                ] },
            ],
        },
        { "ProductId": "ABCDEFGH5678", "ProductKind": "Durable", "LocalizedProperties": [{ "ProductTitle": "Test game one car" }], "DisplaySkuAvailabilities": [{ "Sku": { "SkuType": "full" }, "Availabilities": [sale(3.0, value!({}))] }] },
    ] })
}

fn answer(url: &Url) -> Result<Answer> {
    match url.host_str().unwrap() {
        "store.steampowered.com" => json(value!({ "items": [{ "id": 11 }, { "id": "bad" }] })),
        "api.steampowered.com" => json(steam_answer()),
        "catalog.gog.com" => json(gog_answer()),
        "api.gog.com" => json(value!({})),
        "store-site-backend-static.ak.epicgames.com" => json(epic_answer()),
        _ if url.path().contains("productFamilies") => json(value!({ "ProductIds": ["ABCDEFGH1234", "bad", 7], "HasMorePages": false })),
        "displaycatalog.mp.microsoft.com" => json(xbox_answer()),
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
    shop: Shop,
}

fn set_up_with(reply: impl FnMut(&Url) -> Result<Answer> + Send + 'static, library: Vec<LibraryGame>) -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let db = Database::in_memory().unwrap();
    let internet = Internet::new(reply);
    let (_, gate) = internet.gate(&db);
    let (opened, clock) = (Opened::default(), TestClock::at("2026-12-24T12:00:00Z"));
    let pictures = Pictures::new("shop", folder.path().join("pictures"), Arc::clone(&gate));
    let shop = Shop::new(db.clone(), Arc::clone(&gate), &FEEDS, pictures, Box::new(move || library.clone()), opened.open(), clock.clock());
    Setup { _folder: folder, db, internet, gate, opened, clock, shop }
}

fn set_up() -> Setup {
    set_up_with(answer, vec![])
}

impl Setup {
    fn game(&self, id: &str) -> StoreGame {
        self.shop.get().unwrap().games.into_iter().find(|game| game.id == id).unwrap()
    }

    fn ids(&self) -> Vec<String> {
        self.shop.get().unwrap().games.into_iter().map(|game| game.id).collect()
    }

    fn asked(&self, words: &str) -> bool {
        self.internet.asked().iter().any(|address| address.contains(words))
    }
}

#[test]
fn makes_no_request_while_offline() {
    let setup = set_up();
    setup.gate.set_online(false);
    assert_eq!(setup.shop.load(true).store, None);
    setup.shop.more(&[]);
    setup.shop.search("test game");
    setup.shop.elsewhere("test-game-one");
    assert_eq!(setup.internet.count(), 0);
}

#[test]
fn puts_one_game_sold_by_several_stores_together_and_skips_anything_it_cant_use() {
    let setup = set_up();
    let check = setup.shop.load(false);
    assert_eq!((check.ok, check.message.as_str(), check.store.unwrap().more), (true, "", vec![StoreId::Steam]));
    let mut ids = setup.ids();
    ids.sort();
    assert_eq!(ids, ["costs-nothing", "free-thing", "test-game-one"]);
    let mut prices = setup.game("test-game-one").prices;
    prices.sort_by_key(|price| price.pence);
    assert_eq!(prices, [(StoreId::Gog, 1499), (StoreId::Steam, 1999), (StoreId::Xbox, 2499)].map(|(store, pence)| StorePrice { store, pence }));
    // Its picture was on a site that isn't Epic's.
    assert_eq!(setup.game("free-thing").cover, None);
}

#[test]
fn uses_what_it_has_for_a_few_hours_then_asks_again() {
    let setup = set_up();
    setup.shop.load(false);
    setup.internet.forget();
    setup.clock.forward(KEEP_FOR - 1);
    setup.shop.load(false);
    assert_eq!(setup.internet.count(), 0);
    setup.clock.forward(1);
    setup.shop.load(false);
    assert!(setup.internet.count() > 0);
    setup.internet.forget();
    setup.shop.load(true);
    assert!(setup.internet.count() > 0);
}

#[test]
fn loads_the_next_page_only_from_stores_that_have_one_and_keeps_games_in_place() {
    let mut page = 0;
    let setup = set_up_with(
        move |url| {
            if url.host_str() != Some("api.steampowered.com") {
                return answer(url);
            }
            page += 1;
            if page == 1 {
                return answer(url);
            }
            json(
                value!({ "response": { "metadata": { "total_matching_records": 60 }, "store_items": [steam_item(11, "Test Game: One™", 1500), steam_item(21, "Second page", 500)] } }),
            )
        },
        vec![],
    );
    setup.shop.load(false);
    let mut ids = setup.ids();
    setup.internet.forget();
    setup.shop.more(&[StoreId::Gog]);
    assert_eq!((setup.internet.count(), setup.ids()), (0, ids.clone()));
    let more = setup.shop.more(&[]).store.unwrap().more;
    assert!(setup.internet.count() == 1 && setup.asked("\"start\":50"));
    ids.push("second-page".into());
    assert_eq!((setup.ids(), more), (ids, vec![]));
}

#[test]
fn keeps_going_when_stores_fail_keeps_their_earlier_games_and_tries_only_them_again() {
    let broken = Arc::new(AtomicBool::new(true));
    let is_broken = Arc::clone(&broken);
    let setup = set_up_with(
        move |url| match url.host_str() {
            Some("api.steampowered.com") if is_broken.load(Ordering::SeqCst) => status(429),
            Some("catalog.gog.com") if is_broken.load(Ordering::SeqCst) => bytes("<html>"),
            _ => answer(url),
        },
        vec![],
    );
    let check = setup.shop.load(false);
    assert!(!check.ok && check.message.contains("Steam and GOG couldn’t be reached"), "{}", check.message);
    broken.store(false, Ordering::SeqCst);
    setup.internet.forget();
    assert!(setup.shop.load(false).ok);
    assert!(!setup.asked("epicgames") && !setup.asked("microsoft"));
    broken.store(true, Ordering::SeqCst);
    assert_eq!(setup.shop.load(true).store.unwrap().games.len(), 3);
}

#[test]
fn says_so_when_a_stores_first_page_has_nothing_it_can_read() {
    let check = set_up_with(|_| json(value!({ "changed": true })), vec![]).shop.load(false);
    assert!(!check.ok && check.store.is_none() && check.message.contains("Steam, Epic, GOG and Xbox"));
}

#[test]
fn says_nothing_about_the_stores_when_it_is_switched_offline_partway() {
    let setup = set_up();
    let gate = Arc::clone(&setup.gate);
    setup.internet.reply(move |_| {
        gate.set_online(false);
        Err(LOST)
    });
    assert_eq!(setup.shop.load(false).message, "");
}

#[test]
fn knows_which_games_the_owner_already_has() {
    let mine = LibraryGame {
        id: "steam:11".into(),
        name: "TEST GAME ONE".into(),
        kind: GameKind::Game,
        cover: None,
        hero: None,
        stores: vec![StoreId::Steam],
        installed: true,
        installed_from: vec![StoreId::Steam], owners: Vec::new(), played_by: Vec::new(),
        size_bytes: None,
        minutes_played: None,
        minutes_timed: 0,
        timed_stores: vec![],
        minutes_two_weeks: None,
        minutes_this_week: None,
        last_session: None, joined: false, uninstall_from: vec![], added: None, own: None,
        last_played: None,
    };
    let setup = set_up_with(answer, vec![mine]);
    setup.shop.load(false);
    assert_eq!(setup.game("test-game-one").owned_on, [StoreId::Steam]);
}

#[test]
fn searching_adds_games_with_those_words_and_doesnt_send_the_same_search_twice() {
    let setup = set_up();
    setup.shop.search(" one & game ");
    assert_eq!(setup.ids(), ["test-game-one"]);
    assert!(setup.asked("term=one & game&cc=gb"));
    // Epic can't be searched, so it isn't asked.
    assert!(!setup.asked("epicgames"));
    setup.internet.forget();
    setup.shop.search("One and Game");
    assert_eq!(setup.internet.count(), 0);

    let check = set_up().shop.search("forza");
    assert!(check.ok && check.store.is_none());
}

#[test]
fn downloads_a_picture_the_first_time_it_is_shown_then_uses_the_saved_copy_even_offline() {
    let setup = set_up();
    setup.shop.load(false);
    let cover = setup.game("costs-nothing").cover.unwrap();
    setup.internet.forget();
    let pictures = setup.shop.pictures();
    let [first, second] = std::thread::scope(|scope| [scope.spawn(|| pictures.file(&cover)), scope.spawn(|| pictures.file(&cover))].map(|one| one.join().unwrap()));
    assert!(first.as_ref().unwrap().exists() && first == second);
    assert_eq!(setup.internet.asked(), ["https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/18/abc/header.jpg?t=1"]);
    setup.gate.set_online(false);
    assert_eq!(pictures.file(&cover), first);
    for bad in ["shop/../../secret", "shop/", "steam/11/cover", "shop/0123456789012345678901234567890123456789"] {
        assert_eq!(pictures.file(&format!("{ART}{bad}")), None);
    }
    assert_eq!(pictures.file("nonsense"), None);
}

#[test]
fn downloads_many_pictures_without_getting_stuck_and_skips_anything_that_isnt_one() {
    let setup = set_up_with(
        |url| match url.host_str() {
            Some("api.steampowered.com") => json(value!({ "response": { "store_items": (1..=30).map(|i| steam_item(i, &format!("Many {i}"), 100)).collect::<Vec<_>>() } })),
            Some(host) if host.ends_with("steamstatic.com") && url.path().contains("/7/") => bytes("<svg/>"),
            _ => answer(url),
        },
        vec![],
    );
    let games = setup.shop.load(false).store.unwrap().games;
    let covers: Vec<_> = games.into_iter().filter(|game| game.id.starts_with("many")).map(|game| game.cover.unwrap()).collect();
    let found = AtomicUsize::new(0);
    std::thread::scope(|scope| {
        for cover in &covers {
            scope.spawn(|| found.fetch_add(usize::from(setup.shop.pictures().file(cover).is_some()), Ordering::SeqCst));
        }
    });
    assert_eq!((covers.len(), found.into_inner()), (30, 29));
}

#[test]
fn buying_only_opens_a_page_the_store_itself_listed() {
    let setup = set_up();
    setup.shop.load(false);
    let buy = |id, store| setup.shop.buy_in_browser(id, store).ok;
    assert!(buy("test-game-one", StoreId::Steam) && buy("test-game-one", StoreId::Gog));
    assert!(!buy("test-game-one", StoreId::Epic) && !buy("constructor", StoreId::Steam));
    setup.db.with(|db| db.execute("UPDATE price SET page = 'https://elsewhere.example/' WHERE store = 'steam'", [])).unwrap();
    assert!(!buy("test-game-one", StoreId::Steam));
    assert_eq!(setup.opened.list(), ["https://store.steampowered.com/app/11/", "https://www.gog.com/en/game/one"]);
}

#[test]
fn a_store_window_only_gets_that_stores_own_page_and_is_written_down() {
    let setup = set_up();
    setup.shop.load(false);
    let page = |id, store| setup.shop.checkout(id, store).map(|(page, _)| page.to_string()).ok();
    let written = || setup.db.with(|db| db.query_row("SELECT count(*) FROM activity WHERE reason LIKE '%store window'", [], |row| row.get::<_, i64>(0))).unwrap();
    assert_eq!(page("test-game-one", StoreId::Steam).unwrap(), "https://store.steampowered.com/app/11/");
    assert_eq!(page("test-game-one", StoreId::Epic), None);
    assert_eq!(page("constructor", StoreId::Steam), None);
    assert_eq!(written(), 1);
    setup.gate.set_online(false);
    assert!(setup.shop.checkout("test-game-one", StoreId::Steam).unwrap_err().message.contains("Offline"));
    setup.gate.set_online(true);
    setup.db.with(|db| db.execute("UPDATE price SET page = 'https://elsewhere.example/' WHERE store = 'steam'", [])).unwrap();
    assert_eq!(page("test-game-one", StoreId::Steam), None);
    assert_eq!(written(), 1);
}

fn is_about(url: &Url) -> bool {
    url.as_str().contains("include_full_description")
}

fn steam_about() -> Value {
    value!({ "response": { "store_items": [{
        "basic_info": { "short_description": "Short &amp; sweet.", "developers": [{ "name": "A Maker" }, { "name": 7 }], "publishers": [{ "name": "A Seller" }] },
        "full_description_bbcode": "[h2]More[/h2][list][*]One[*]Two[/list][img src=\"x.jpg\"][/img]<script>bad()</script>",
        "release": { "steam_release_date": 1691074826 },
        "reviews": { "summary_filtered": { "percent_positive": 96, "review_count": 10 } },
        "assets": { "asset_url_format": "steam/apps/11/${FILENAME}?t=1", "library_hero": "hero.jpg" },
        "screenshots": { "all_ages_screenshots": [{ "filename": "steam/apps/11/ss_1.jpg?t=1" }, { "filename": null }], "mature_content_screenshots": [{ "filename": "steam/apps/11/ss_2.jpg" }] },
    }] } })
}

#[test]
fn a_games_page_shows_what_the_first_store_says_and_saves_it_for_a_week() {
    let setup = set_up_with(|url| if is_about(url) { json(steam_about()) } else { answer(url) }, vec![]);
    setup.shop.load(false);
    setup.internet.forget();
    let page = setup.shop.page("test-game-one");
    let expected = StorePage {
        from: Some(StoreId::Steam),
        description: Some("Short & sweet.\n\nMore\n• One\n• Two".into()),
        developers: vec!["A Maker".into()],
        publishers: vec!["A Seller".into()],
        released: Some("2023-08-03T15:00:26.000Z".into()),
        reviews: Some(Reviews { percent: 96.0, count: 10.0 }),
        problem: None,
        hero: page.hero.clone(),
        screenshots: page.screenshots.clone(),
    };
    assert_eq!((&page, page.screenshots.len(), setup.internet.count()), (&expected, 1, 1));
    setup.shop.pictures().file(&page.screenshots[0]);
    assert_eq!(setup.internet.asked()[1], "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/11/ss_1.600x338.jpg?t=1");

    setup.shop.page("test-game-one");
    assert_eq!(setup.internet.count(), 2);
    setup.clock.forward(KEEP_ABOUT_FOR);
    setup.shop.page("test-game-one");
    assert_eq!(setup.internet.count(), 3);
    setup.clock.forward(KEEP_ABOUT_FOR);
    setup.gate.set_online(false);
    assert!(setup.shop.page("test-game-one").description.unwrap().contains("Short"));
    assert_eq!(setup.internet.count(), 3);
}

#[test]
fn a_games_page_says_plainly_when_there_is_no_description() {
    let setup = set_up();
    setup.shop.load(false);
    let page = setup.shop.page("test-game-one");
    assert_eq!((page.description, page.problem.as_deref()), (None, Some("Steam, GOG and Xbox don’t give a description of this game.")));
    assert_eq!(setup.shop.page("free-thing").problem.unwrap(), "Epic doesn’t give a description of this game.");
    setup.gate.set_online(false);
    assert!(setup.shop.page("costs-nothing").problem.unwrap().contains("Aether is Offline"));
    assert!(setup.shop.page("no-such-game").problem.unwrap().contains("can’t find this game"));
}

#[test]
fn a_games_page_uses_another_stores_words_when_one_cant_be_reached() {
    let setup = set_up_with(
        |url| match url.host_str() {
            _ if is_about(url) => status(500),
            Some("api.gog.com") => json(value!({
                "description": "<p>From <b>GOG</b></p>",
                "_embedded": { "product": { "globalReleaseDate": "1999-06-01T00:00:00+02:00" }, "developers": [{ "name": "A Maker" }] },
                "_links": { "backgroundImage": { "href": "https://evil.example/x.jpg" } },
            })),
            _ => answer(url),
        },
        vec![],
    );
    setup.shop.load(false);
    let page = setup.shop.page("test-game-one");
    assert_eq!((page.from, page.description.as_deref(), page.released.as_deref()), (Some(StoreId::Gog), Some("From GOG"), Some("1999-06-01T00:00:00.000Z")));
    assert_eq!((page.developers, page.hero, page.problem), (vec!["A Maker".to_owned()], None, None));
}

#[test]
fn asks_only_the_missing_stores_whether_they_sell_it_once_and_only_keeps_the_same_game() {
    let setup = set_up_with(
        |url| {
            if url.as_str().contains("like:Costs") || url.as_str().contains("like%3ACosts") {
                return json(value!({ "pages": 1, "products": [gog_item("31", "Costs Nothing"), gog_item("32", "Costs Nothing 2")] }));
            }
            answer(url)
        },
        vec![],
    );
    setup.shop.load(false);
    setup.internet.forget();
    setup.shop.elsewhere("costs-nothing");
    assert_eq!(setup.game("costs-nothing").prices.iter().map(|price| price.store).collect::<Vec<_>>(), [StoreId::Steam, StoreId::Gog]);
    assert!(!setup.ids().contains(&"costs-nothing-2".to_owned()) && !setup.asked("steampowered"));
    let count = setup.internet.count();
    setup.shop.elsewhere("costs-nothing");
    assert_eq!(setup.internet.count(), count);
}

fn tags(ids: &[&str]) -> Vec<&'static Tag> {
    ids.iter().map(|id| find(id).unwrap()).collect()
}

fn slugs(names: &[&str]) -> Value {
    names.iter().map(|name| value!({ "slug": name })).collect()
}

/// Steam and GOG each sell a roguelike shooter, and each also sends back a game that isn't one.
fn tagged_answer(url: &Url) -> Result<Answer> {
    match url.host_str().unwrap() {
        "api.steampowered.com" => json(value!({ "response": { "metadata": { "total_matching_records": 60 }, "store_items": [
            with(steam_item(41, "Deep Run", 900), value!({ "tagids": [1663, 1716] })),
            with(steam_item(42, "Only a shooter", 900), value!({ "tagids": [1663] })),
        ] } })),
        "catalog.gog.com" => json(value!({ "pages": 1, "products": [
            with(gog_item("51", "Deep Run"), value!({ "features": slugs(&["single"]), "tags": slugs(&["fps", "roguelite"]) })),
            with(gog_item("52", "Only a roguelike"), value!({ "tags": slugs(&["roguelike"]) })),
        ] })),
        _ => answer(url),
    }
}

#[test]
fn finds_games_with_every_tag_and_joins_what_the_stores_say() {
    let setup = set_up_with(tagged_answer, vec![]);
    let found = setup.shop.tagged(&tags(&["roguelike", "fps"]), &[], false);
    assert_eq!((found.check.ok, setup.ids(), found.more), (true, vec!["deep-run".to_owned()], vec![StoreId::Steam]));
    assert_eq!(setup.game("deep-run").tags, ["singleplayer", "fps", "roguelike"]);
    assert_eq!(setup.shop.tags_of("DEEP RUN™"), ["singleplayer", "fps", "roguelike"]);
    assert!(setup.shop.tags_of("Something else").is_empty());
    let mine = [("a", "Deep Run™", vec!["co-op", "fps"]), ("b", "Something else", vec!["rpg"]), ("c", "Unknown", vec![])];
    let all = setup.shop.add_tags(mine.map(|(id, name, tags)| (id.to_owned(), (name.to_owned(), tags))).into());
    assert_eq!((all.len(), &all["a"][..], &all["b"][..]), (2, &["singleplayer", "co-op", "fps", "roguelike"][..], &["rpg"][..]));
    assert!(setup.asked(r#""tagids_must_match":[{"tagids":[1663]},{"tagids":[1716,"#) && setup.asked("&tags=in:roguelike,roguelite"));
    // Neither says which games are roguelikes, so they aren't asked.
    assert!(!setup.asked("epicgames") && !setup.asked("microsoft"));
}

#[test]
fn asks_for_the_same_tags_once_then_only_for_the_next_page() {
    let setup = set_up_with(tagged_answer, vec![]);
    let find = |ids: &[&str], stores: &[StoreId], next| setup.shop.tagged(&tags(ids), stores, next);
    find(&["fps", "roguelike"], &[StoreId::Gog], false);
    assert!(setup.asked("gog.com") && !setup.asked("steampowered"));
    find(&["roguelike", "fps"], &[], false);
    assert_eq!(setup.internet.count(), 2);
    assert_eq!(find(&["roguelike", "fps"], &[], false).more, [StoreId::Steam]);
    assert_eq!(setup.internet.count(), 2);
    assert_eq!(find(&["roguelike", "fps"], &[], true).more, []);
    assert!(setup.internet.count() == 3 && setup.asked("\"start\":50"));
    // Loading the lists again forgets the games these found.
    setup.shop.load(true);
    setup.internet.forget();
    find(&["roguelike", "fps"], &[], false);
    assert_eq!(setup.internet.count(), 2);
}

#[test]
fn asks_microsoft_for_a_broad_type_and_gog_for_one_of_each_kind() {
    let setup = set_up();
    setup.shop.tagged(&tags(&["singleplayer", "co-op", "rpg", "horror"]), &[], false);
    assert!(setup.asked("&category=Role playing"));
    assert!(setup.asked("&features=in:coop&genres=in:rpg&tags=in:horror,"));
}

#[test]
fn tries_a_store_again_when_it_couldnt_be_asked_for_tags() {
    let setup = set_up_with(|url| if url.host_str() == Some("catalog.gog.com") { status(500) } else { tagged_answer(url) }, vec![]);
    let find = || setup.shop.tagged(&tags(&["fps"]), &[], false);
    let found = find();
    assert!(!found.check.ok && found.check.message.contains("GOG couldn’t be reached") && setup.ids().len() == 2);
    setup.internet.forget();
    find();
    assert!(setup.asked("gog.com") && !setup.asked("steampowered"));
    setup.gate.set_online(false);
    setup.internet.forget();
    assert!(find().more.is_empty() && setup.internet.count() == 0);
}

#[test]
fn keeps_games_saved_by_an_older_aether_and_asks_again_for_their_tags() {
    let setup = set_up();
    setup.shop.load(false);
    let file = setup._folder.path().join("older.db");
    setup.db.with(|db| db.execute("VACUUM INTO ?", [file.to_str().unwrap()])).unwrap();
    rusqlite::Connection::open(&file).unwrap().execute_batch(
        "ALTER TABLE price DROP COLUMN tags; ALTER TABLE price DROP COLUMN makers; DROP TABLE maker; DROP TABLE game_news; DROP TABLE session; DROP TABLE session_day; DROP TABLE store_total; DROP TABLE missed; DROP TABLE recap; DROP TABLE favourite; DROP TABLE collection; DROP TABLE collection_copy; DROP TABLE wish; DROP TABLE wish_copy; DROP TABLE hidden_copy; DROP TABLE pinned_copy; DROP TABLE listed_copy; DROP TABLE joined_copy; DROP TABLE trophy; DROP TABLE own_file; DROP TABLE seen_copy; DROP TABLE seen_source; DROP TABLE stardust; DROP TABLE nimbus_item; DROP TABLE review; DROP TABLE review_copy; DROP TABLE account; DROP TABLE owned;
         CREATE TABLE account (store TEXT PRIMARY KEY, secret BLOB NOT NULL, account_id TEXT NOT NULL, checked_at TEXT NOT NULL) STRICT;
         CREATE TABLE owned (store TEXT NOT NULL, store_id TEXT NOT NULL, name TEXT NOT NULL, minutes INTEGER, minutes_two_weeks INTEGER, last_played TEXT, PRIMARY KEY (store, store_id)) STRICT;
         PRAGMA user_version = 7",
    ).unwrap();

    let pictures = Pictures::new("shop", setup._folder.path().join("others"), Arc::clone(&setup.gate));
    let shop = Shop::new(Database::open(&file).unwrap(), Arc::clone(&setup.gate), &FEEDS, pictures, Box::new(Vec::new), setup.opened.open(), setup.clock.clock());
    assert_eq!(shop.get().unwrap().games.len(), 3);
    setup.internet.forget();
    shop.load(false);
    assert!(setup.internet.count() > 0);
}

fn by(developers: &[&str], publishers: &[&str]) -> Value {
    // Steam gives a number only to makers with a page of their own.
    let people = |names: &[&str]| -> Value { names.iter().map(|name| value!({ "name": name, "creator_clan_account_id": if name.starts_with("A Maker") { value!(77) } else { Value::Null } })).collect() };
    value!({ "basic_info": { "developers": people(developers), "publishers": people(publishers) } })
}

/// A Maker has games at three stores, which each write its name in their own way and also send back a game by someone else.
fn maker_answer(url: &Url) -> Result<Answer> {
    match (url.host_str().unwrap(), url.path()) {
        ("store.steampowered.com", "/search/results/") => {
            let rows = if url.query().unwrap().contains("developer=") { r#"<a data-ds-appid="61"></a><a data-ds-appid="7,8"></a>"# } else { r#"<a data-ds-appid="61"></a><a data-ds-appid="62"></a>"# };
            json(value!({ "success": 1, "total_count": 60, "results_html": rows }))
        }
        ("store.steampowered.com", "/curator/77/ajaxgetcreatorhomeinfo") => {
            json(value!({ "tag_line_localized": "We make <b>small</b> games.", "avatar_url_full_size": "https://avatars.fastly.steamstatic.com/77.jpg", "hidden": false }))
        }
        ("api.steampowered.com", _) => json(value!({ "response": { "metadata": { "total_matching_records": 1 }, "store_items": [
            with(steam_item(61, "Own Game", 900), by(&["A Maker Co., Ltd."], &["A Maker Co., Ltd."])),
            with(steam_item(62, "Someone’s Game", 900), by(&["Someone"], &["A Maker Co., Ltd."])),
            with(steam_item(63, "Another Game", 900), by(&["Someone"], &["Someone"])),
        ] } })),
        ("catalog.gog.com", _) => json(value!({ "pages": 1, "products": [
            with(gog_item("71", "Own Game"), value!({ "developers": ["A Maker"], "publishers": ["A Seller"] })),
            with(gog_item("72", "Old Game"), value!({ "developers": ["A MAKER, Inc."], "publishers": [] })),
            with(gog_item("73", "Nobody’s Game"), value!({ "developers": 7 })),
        ] })),
        _ => answer(url),
    }
}

#[test]
fn finds_a_makers_games_at_every_store_and_what_steam_says_about_them() {
    let setup = set_up_with(maker_answer, vec![]);
    let found = setup.shop.made_by("A Maker", false);
    assert_eq!((found.check.ok, found.more), (true, vec![StoreId::Steam]));
    assert_eq!((found.maker.developed.clone(), found.maker.published.clone()), (vec!["own-game".to_owned(), "old-game".to_owned()], vec!["someones-game".to_owned()]));
    // Games by anyone else aren't kept.
    assert_eq!(setup.ids().len(), 3);
    assert_eq!(found.maker.description.as_deref(), Some("We make small games."));
    assert!(found.maker.picture.as_ref().unwrap().starts_with(ART));
    assert!(setup.asked("developers=in:a-maker") && setup.asked("publishers=in:a-maker"));
    assert!(setup.asked("query=A Maker") && !setup.asked("epicgames"));

    // Everything stays for when Aether is Offline, whichever way the name is written.
    setup.gate.set_online(false);
    setup.internet.forget();
    let saved = setup.shop.made_by("A MAKER LLC", false);
    assert_eq!((&saved.maker, setup.internet.count()), (&found.maker, 0));
    assert_eq!(setup.shop.maker("a maker"), found.maker);
    assert_eq!(setup.shop.maker("Nobody at all"), Default::default());
    assert_eq!(setup.shop.makers_of("own game™"), Makers { developers: vec!["A Maker Co., Ltd.".into()], publishers: vec!["A Maker Co., Ltd.".into()] });
    let known = Makers { developers: vec!["Somebody".into()], publishers: vec![] };
    let mine = [("a", "Own Game™", Makers::default()), ("b", "Own Game", known.clone()), ("c", "Unknown", Makers::default())];
    let all = setup.shop.add_makers(mine.map(|(id, name, makers)| (id.to_owned(), (name.to_owned(), makers))).into());
    assert_eq!((all.len(), &all["a"].developers[0][..], &all["b"].developers, &all["b"].publishers[0][..]), (2, "A Maker Co., Ltd.", &known.developers, "A Maker Co., Ltd."));
}

#[test]
fn asks_about_a_maker_once_then_only_for_the_next_page_with_each_stores_own_spelling() {
    let setup = set_up_with(maker_answer, vec![]);
    setup.shop.made_by("A Maker", false);
    let count = setup.internet.count();
    setup.shop.made_by("a maker, inc", false);
    assert_eq!(setup.internet.count(), count);
    setup.internet.forget();
    setup.shop.made_by("A Maker", true);
    assert!(setup.asked("developer=A Maker Co., Ltd.&") && setup.asked("start=50") && !setup.asked("curator") && !setup.asked("gog.com"));
    setup.internet.forget();
    assert!(setup.shop.made_by("  ", false).check.ok && setup.internet.count() == 0);
}

#[test]
fn shows_a_makers_games_when_steam_wont_say_anything_about_them() {
    let setup = set_up_with(|url| if url.path().contains("curator") || url.host_str() == Some("catalog.gog.com") { status(500) } else { maker_answer(url) }, vec![]);
    let found = setup.shop.made_by("A Maker", false);
    assert_eq!((found.maker.description, found.maker.developed.len()), (None, 1));
    assert!(!found.check.ok && found.check.message.contains("GOG couldn’t be reached"));
}

#[test]
fn a_games_page_fills_in_who_made_it_from_the_other_stores() {
    let setup = set_up_with(maker_answer, vec![]);
    setup.shop.made_by("A Maker", false);
    let page = setup.shop.page("own-game");
    assert_eq!((page.developers, page.publishers), (vec!["A Maker Co., Ltd.".to_owned()], vec!["A Maker Co., Ltd.".to_owned()]));
}

#[test]
fn remembers_the_last_games_viewed_until_the_owner_clears_them() {
    let setup = set_up();
    setup.shop.load(false);
    assert!(setup.shop.get().unwrap().viewed.is_empty());
    setup.shop.view("test-game-one");
    assert_eq!(setup.shop.view("costs-nothing"), ["costs-nothing", "test-game-one"]);
    assert_eq!(setup.shop.view("test-game-one"), ["test-game-one", "costs-nothing"], "each is there once, the last one first");
    assert_eq!(setup.shop.view("made-up").len(), 2, "it isn't for sale");
    assert_eq!(setup.shop.get().unwrap().viewed, ["test-game-one", "costs-nothing"]);
    setup.internet.forget();
    setup.gate.set_online(false);
    setup.shop.view("free-thing");
    assert_eq!((setup.internet.count(), setup.shop.get().unwrap().viewed.len()), (0, 3));
    assert!(setup.shop.forget_viewed().ok && setup.shop.get().unwrap().viewed.is_empty());
}

#[test]
fn keeps_a_game_that_was_viewed_when_it_leaves_the_stores_list() {
    let mut lists = 0;
    let setup = set_up_with(
        move |url| {
            if url.host_str() != Some("api.steampowered.com") {
                return answer(url);
            }
            // The first list has it, the second doesn't, and then Aether asks about it by name.
            lists += 1;
            let items = match lists {
                1 => vec![steam_item(31, "Seen", 1000), steam_item(32, "Not seen", 1000)],
                2 => vec![steam_item(33, "Newer", 1000)],
                _ => vec![steam_item(31, "Seen", 700)],
            };
            json(value!({ "response": { "metadata": { "total_matching_records": 1 }, "store_items": items } }))
        },
        vec![],
    );
    setup.shop.load(false);
    setup.shop.view("seen");
    setup.shop.load(true);
    let ids = setup.ids();
    assert!(ids.contains(&"seen".to_owned()) && !ids.contains(&"not-seen".to_owned()), "{ids:?}");
    assert_eq!(setup.game("seen").prices, [StorePrice { store: StoreId::Steam, pence: 700 }], "with its price now, not the old one");
    assert_eq!(setup.shop.get().unwrap().viewed, ["seen"]);
}
