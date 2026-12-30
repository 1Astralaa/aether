mod common;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use aether_core::Result;
use aether_core::database::Database;
use aether_core::net::{Answer, NetworkGate};
use aether_core::settings::Settings;
use aether_core::shared::{GameKind, LibraryGame, Popup, StoreId, Wish, WishAlert};
use aether_core::shop::pictures::Pictures;
use aether_core::shop::wishlist::{HIGHEST_TARGET, WishBook};
use aether_core::shop::{KEEP_FOR, Shop};
use aether_core::stores::FEEDS;
use common::{Internet, LOST, Opened, TestClock, json};
use serde_json::{Value, json as value};
use tempfile::TempDir;
use url::Url;

/// What each made-up store says now. None of these games are real.
#[derive(Clone)]
struct Stores {
    /// Whether "Wanted" is in Steam's list of popular games. It is still for sale if not.
    popular: bool,
    steam: Option<u32>,
    gog: Option<u32>,
    xbox: Option<u32>,
    /// Whether Epic is giving "Wanted" away.
    epic_free: bool,
    broken: Vec<&'static str>,
}

const USUAL: u32 = 2000;

fn steam_item(id: u32, name: &str, pence: u32) -> Value {
    value!({
        "appid": id, "type": 0, "name": name,
        "best_purchase_option": { "final_price_in_cents": pence.to_string(), "original_price_in_cents": USUAL.to_string(), "formatted_final_price": format!("£{}", f64::from(pence) / 100.0) },
        "assets": { "asset_url_format": format!("steam/apps/{id}/${{FILENAME}}?t=1"), "header": "header.jpg" },
    })
}

fn epic_item(id: &str, name: &str) -> Value {
    value!({ "id": id, "title": name, "productSlug": id, "price": { "totalPrice": { "discountPrice": 0, "currencyCode": "GBP" } } })
}

fn xbox_products(pence: u32) -> Value {
    let price = value!({ "ListPrice": f64::from(pence) / 100.0, "MSRP": 20.0, "CurrencyCode": "GBP" });
    let sale = value!({ "Actions": ["Purchase"], "Conditions": { "ClientConditions": { "AllowedPlatforms": [{ "PlatformName": "Windows.Desktop" }] } }, "OrderManagementData": { "Price": price } });
    value!([{ "ProductId": "WANTEDWANTED", "ProductKind": "Game", "LocalizedProperties": [{ "ProductTitle": "Wanted" }], "DisplaySkuAvailabilities": [{ "Sku": { "SkuType": "full" }, "Availabilities": [sale] }] }])
}

impl Stores {
    fn answer(&self, url: &Url) -> Result<Answer> {
        let host = url.host_str().unwrap();
        if self.broken.contains(&host) {
            return Err(LOST);
        }
        let wanted = self.steam.map(|pence| steam_item(1, "Wanted", pence));
        match host {
            "api.steampowered.com" if url.path().contains("GetItems") => json(value!({ "response": { "store_items": [wanted] } })),
            "api.steampowered.com" => {
                let mut games = vec![steam_item(2, "Popular", 500)];
                games.extend(wanted.filter(|_| self.popular));
                json(value!({ "response": { "store_items": games } }))
            }
            "catalog.gog.com" => {
                let games: Vec<Value> = self.gog.iter().map(|pence| value!({ "id": "9", "title": "Wanted", "storeLink": "https://www.gog.com/en/game/wanted", "price": { "finalMoney": { "amount": f64::from(*pence) / 100.0, "currency": "GBP" } } })).collect();
                json(value!({ "products": games }))
            }
            "api.gog.com" => {
                let items: Vec<Value> = self.gog.iter().map(|pence| value!({ "_embedded": { "product": { "id": 9 }, "prices": [
                    { "currency": { "code": "USD" }, "basePrice": "1 USD", "finalPrice": "1 USD" },
                    { "currency": { "code": "GBP" }, "basePrice": "2000 GBP", "finalPrice": format!("{pence} GBP") },
                ] } })).collect();
                json(value!({ "_embedded": { "items": items } }))
            }
            "store-site-backend-static.ak.epicgames.com" => {
                let mut games = vec![epic_item("e1", "Other")];
                if self.epic_free {
                    games.push(epic_item("e2", "Wanted"));
                }
                json(value!({ "data": { "Catalog": { "searchStore": { "elements": games } } } }))
            }
            _ if url.path().contains("productFamilies") => json(value!({ "ProductIds": if self.xbox.is_some() { vec!["WANTEDWANTED"] } else { vec![] } })),
            _ => json(value!({ "Products": self.xbox.map_or(value!([]), xbox_products) })),
        }
    }
}

struct Setup {
    _folder: TempDir,
    db: Database,
    stores: Arc<Mutex<Stores>>,
    internet: Internet,
    gate: Arc<NetworkGate>,
    clock: TestClock,
    mine: Arc<Mutex<Vec<LibraryGame>>>,
    settings: Arc<Settings>,
    shop: Arc<Shop>,
    book: WishBook,
}

/// "Wanted" is on the wishlist from the start, at £20 on Steam.
fn set_up() -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let db = Database::in_memory().unwrap();
    let stores = Arc::new(Mutex::new(Stores { popular: true, steam: Some(USUAL), gog: None, xbox: None, epic_free: false, broken: vec![] }));
    let now = Arc::clone(&stores);
    let internet = Internet::new(move |url| now.lock().unwrap().answer(url));
    let (_, gate) = internet.gate(&db);
    let clock = TestClock::at("2026-12-30T12:00:00Z");
    let pictures = Pictures::new("shop", folder.path().join("pictures"), Arc::clone(&gate));
    let mine = Arc::new(Mutex::new(vec![]));
    let library = Arc::clone(&mine);
    let shop = Arc::new(Shop::new(db.clone(), Arc::clone(&gate), &FEEDS, pictures, Box::new(move || library.lock().unwrap().clone()), Opened::default().open(), clock.clock()));
    let settings = Arc::new(Settings::new(db.clone()));
    let book = WishBook::new(Arc::clone(&shop), Arc::clone(&settings));
    shop.load(false);
    assert!(book.add("wanted").ok);
    internet.forget();
    Setup { _folder: folder, db, stores, internet, gate, clock, mine, settings, shop, book }
}

impl Setup {
    fn stores(&self, change: impl FnOnce(&mut Stores)) {
        change(&mut self.stores.lock().unwrap());
    }

    fn wish(&self) -> Wish {
        self.book.get().games.into_iter().next().unwrap()
    }

    fn prices(&self) -> Vec<(StoreId, u32)> {
        self.wish().prices.iter().map(|price| (price.store, price.pence)).collect()
    }

    /// What Aether says the next time the prices are due.
    fn later(&self) -> Vec<Popup> {
        self.clock.forward(KEEP_FOR);
        self.book.look(|| false)
    }

    fn says(&self) -> Vec<String> {
        self.later().into_iter().map(|popup| format!("{}: {}", popup.game, popup.description)).collect()
    }
}

#[test]
fn remembers_a_game_once_with_its_price_when_it_was_added() {
    let setup = set_up();
    assert!(setup.book.add("wanted").ok && setup.book.add("popular").ok);
    let games = setup.book.get().games;
    assert_eq!(games.iter().map(|wish| wish.name.as_str()).collect::<Vec<_>>(), ["Popular", "Wanted"]);
    assert_eq!((games[1].added_pence, games[1].alert, games[1].is_new, games[1].game.as_deref()), (Some(USUAL), WishAlert::Drop, false, Some("wanted")));
    assert!(!setup.book.add("no-such-game").ok);
}

#[test]
fn says_once_when_a_game_gets_cheaper_and_again_when_it_drops_further() {
    let setup = set_up();
    assert_eq!(setup.says(), Vec::<String>::new());
    setup.stores(|stores| stores.steam = Some(1000));
    let said = setup.later();
    assert_eq!((said.len(), said[0].title.as_str(), said[0].game.as_str(), said[0].description.as_str(), said[0].price), (1, "Wanted", "Down from £20.00", "£10.00 on Steam", true));
    assert!(setup.wish().is_new && setup.wish().prices[0].was == Some(USUAL));
    assert_eq!(setup.says(), Vec::<String>::new());
    setup.stores(|stores| stores.steam = Some(505));
    assert_eq!(setup.says(), ["Down from £10.00: £5.05 on Steam"]);
    // The sale ends, and then there's another.
    setup.stores(|stores| stores.steam = Some(USUAL));
    assert_eq!(setup.says(), Vec::<String>::new());
    assert_eq!(setup.wish().prices[0].was, None);
    setup.stores(|stores| stores.steam = Some(1500));
    assert_eq!(setup.says().len(), 1);
    setup.book.seen();
    assert!(!setup.wish().is_new);
}

#[test]
fn waits_for_the_owners_price() {
    let setup = set_up();
    let id = setup.wish().id;
    assert_eq!(setup.book.set_alert(id, WishAlert::Price { pence: 1000 }).wishlist.games[0].alert, WishAlert::Price { pence: 1000 });
    setup.stores(|stores| stores.steam = Some(1001));
    assert_eq!(setup.says(), Vec::<String>::new());
    setup.stores(|stores| stores.steam = Some(1000));
    assert_eq!(setup.says(), ["At your price of £10.00: £10.00 on Steam"]);
    assert_eq!(setup.says(), Vec::<String>::new());
    setup.stores(|stores| stores.steam = Some(USUAL));
    setup.says();
    setup.stores(|stores| stores.steam = Some(1000));
    assert_eq!(setup.says().len(), 1);

    // It already costs less than this, which the owner can see.
    setup.book.set_alert(id, WishAlert::Price { pence: 1500 });
    assert_eq!(setup.says(), Vec::<String>::new());
    setup.book.set_alert(id, WishAlert::Off);
    setup.stores(|stores| stores.steam = Some(100));
    assert_eq!(setup.says(), Vec::<String>::new());
    assert!(!setup.book.set_alert(id, WishAlert::Price { pence: HIGHEST_TARGET + 1 }).ok);
    assert!(!setup.book.set_alert(404, WishAlert::Off).ok);
}

#[test]
fn follows_a_game_that_leaves_the_stores_popular_list() {
    let setup = set_up();
    setup.stores(|stores| stores.popular = false);
    setup.shop.load(true);
    assert_eq!(setup.prices(), [(StoreId::Steam, USUAL)]);
    let games: Vec<String> = setup.shop.get().unwrap().games.into_iter().map(|game| game.name).collect();
    assert_eq!(games.last().unwrap(), "Wanted", "it doesn’t push in front of popular games");
    setup.stores(|stores| stores.steam = Some(900));
    setup.shop.load(true);
    assert_eq!(setup.prices(), [(StoreId::Steam, 900)]);
    // The Store found it, and the wishlist still says so.
    assert_eq!(setup.book.look(|| false).len(), 1);
}

#[test]
fn asks_every_store_that_sells_it_and_says_the_cheapest() {
    let setup = set_up();
    setup.stores(|stores| (stores.gog, stores.xbox) = (Some(1500), Some(1800)));
    setup.shop.load(true);
    assert_eq!(setup.prices(), [(StoreId::Gog, 1500), (StoreId::Xbox, 1800), (StoreId::Steam, USUAL)]);
    assert!(setup.book.look(|| false).is_empty(), "GOG was cheaper all along, so that isn’t a drop");
    setup.stores(|stores| (stores.gog, stores.xbox, stores.steam) = (Some(1400), Some(700), Some(800)));
    assert_eq!(setup.says(), ["Down from £15.00: £7.00 on Xbox"]);
    assert!(setup.wish().prices.iter().all(|price| price.was == Some(USUAL)));
}

#[test]
fn says_when_epic_gives_one_away_and_forgets_that_price_when_it_ends() {
    let setup = set_up();
    setup.stores(|stores| stores.epic_free = true);
    assert_eq!(setup.says(), ["Down from £20.00: Free on Epic"]);
    setup.stores(|stores| stores.epic_free = false);
    assert_eq!(setup.says(), Vec::<String>::new());
    assert_eq!(setup.prices(), [(StoreId::Steam, USUAL)]);
}

#[test]
fn keeps_a_game_that_is_no_longer_for_sale_and_notices_if_it_comes_back() {
    let setup = set_up();
    setup.stores(|stores| (stores.steam, stores.popular) = (None, false));
    setup.later();
    let gone = setup.wish();
    assert_eq!((gone.name.as_str(), gone.game, gone.prices.len()), ("Wanted", None, 0));
    setup.stores(|stores| stores.steam = Some(1200));
    assert_eq!(setup.says(), ["Down from £20.00: £12.00 on Steam"]);
    assert_eq!(setup.wish().game.as_deref(), Some("wanted"));
}

#[test]
fn asks_only_when_prices_are_old_and_leaves_a_broken_store_alone_for_a_while() {
    let setup = set_up();
    setup.book.look(|| false);
    assert_eq!(setup.internet.count(), 0);
    setup.stores(|stores| stores.broken = vec!["api.steampowered.com"]);
    setup.later();
    let asked = setup.internet.count();
    assert!(asked > 0);
    setup.book.look(|| false);
    assert_eq!(setup.internet.count(), asked);
    assert_eq!(setup.prices(), [(StoreId::Steam, USUAL)], "the last price stays");
    let check = setup.book.check(true);
    assert!(!check.ok && check.message.starts_with("Steam couldn’t be reached"));
    setup.stores(|stores| (stores.broken, stores.steam) = (vec![], Some(1000)));
    setup.clock.forward(10 * 60_000);
    assert_eq!(setup.book.look(|| false).len(), 1);
}

#[test]
fn asks_nothing_while_offline_or_when_the_list_is_empty() {
    let setup = set_up();
    setup.gate.set_online(false);
    setup.later();
    assert!(!setup.book.check(true).ok);
    setup.gate.set_online(true);
    setup.book.remove(setup.wish().id);
    setup.later();
    assert!(setup.book.check(true).ok);
    assert_eq!(setup.internet.count(), 0);
}

#[test]
fn waits_until_a_game_is_closed_and_never_mentions_one_the_owner_has() {
    let setup = set_up();
    setup.stores(|stores| stores.steam = Some(1000));
    setup.clock.forward(KEEP_FOR);
    let asked = AtomicBool::new(false);
    assert!(setup.book.look(|| !asked.swap(true, Ordering::SeqCst)).is_empty());
    assert!(asked.load(Ordering::SeqCst) && !setup.wish().is_new);
    assert_eq!(setup.book.look(|| false).len(), 1);

    let bought = LibraryGame {
        id: "steam:1".into(),
        name: "WANTED™".into(),
        kind: GameKind::Game,
        cover: None,
        hero: None,
        stores: vec![StoreId::Steam],
        installed: false,
        installed_from: Vec::new(),
        owners: Vec::new(),
        played_by: Vec::new(),
        size_bytes: None,
        minutes_played: None,
        minutes_two_weeks: None,
        minutes_this_week: None,
        last_session: None,
        last_played: None,
    };
    setup.mine.lock().unwrap().push(bought);
    assert_eq!(setup.wish().owned_on, [StoreId::Steam]);
    setup.stores(|stores| stores.steam = Some(500));
    assert_eq!(setup.says(), Vec::<String>::new());
}

#[test]
fn shows_no_popups_if_they_are_off_but_still_marks_the_game() {
    let setup = set_up();
    assert!(!setup.book.set_popups(false).wishlist.popups);
    assert!(!Settings::new(setup.db.clone()).price_popups() && !setup.settings.price_popups());
    setup.stores(|stores| stores.steam = Some(1000));
    assert_eq!(setup.says(), Vec::<String>::new());
    assert!(setup.wish().is_new);
}

#[test]
fn puts_a_removed_game_back_until_aether_closes() {
    let setup = set_up();
    let id = setup.wish().id;
    setup.book.set_alert(id, WishAlert::Price { pence: 700 });
    let before = setup.wish();
    assert!(setup.book.remove(id).wishlist.games.is_empty());
    assert_eq!(setup.book.restore(id).wishlist.games, [before]);
    setup.book.remove(id);
    WishBook::new(Arc::clone(&setup.shop), Arc::clone(&setup.settings));
    assert!(!setup.book.restore(id).ok);
}
