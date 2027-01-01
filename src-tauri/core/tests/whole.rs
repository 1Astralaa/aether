//! Every part of Aether at once, put together as in `src-tauri/src/main.rs`, on a made-up PC with 1,000 games.

mod common;

use std::sync::Arc;
use std::time::{Duration, Instant};

use aether_core::Result;
use aether_core::accounts::Accounts;
use aether_core::added::Added;
use aether_core::collections::Collections;
use aether_core::database::Database;
use aether_core::downloads::Downloads;
use aether_core::joins::Joins;
use aether_core::library::{Adapters, Library};
use aether_core::makers::headings;
use aether_core::net::{ActivityLog, NetworkGate};
use aether_core::news::News;
use aether_core::guides::Guides;
use aether_core::news::games::GamesNews;
use aether_core::profile::Profiles;
use aether_core::programs::Running;
use aether_core::recaps::RecapBook;
use aether_core::sessions::Sessions;
use aether_core::settings::Settings;
use aether_core::shared::{GameKind, OwnChoice, OwnCover, StoreId};
use aether_core::shop::Shop;
use aether_core::shop::pictures::Pictures;
use aether_core::shop::tags;
use aether_core::shop::wishlist::WishBook;
use aether_core::stores::own::OwnFiles;
use aether_core::stores::steam::SteamAdapter;
use aether_core::stores::{FEEDS, NEWS};
use aether_core::testing::{big_steam, write};
use aether_core::time::HOUR;
use aether_core::unlocks::Unlocks;
use aether_core::update::Updates;
use aether_core::vault::Vault;
use common::{Internet, Opened, TestClock, json, status};
use serde_json::json as value;
use tempfile::TempDir;

const GAMES: usize = 1000;
const KEY: &str = "0123456789ABCDEF0123456789ABCDEF";
const STORES: [StoreId; 4] = [StoreId::Steam, StoreId::Epic, StoreId::Gog, StoreId::Xbox];

struct Plain;

impl Vault for Plain {
    fn encrypt(&self, words: &str) -> Result<Vec<u8>> {
        Ok(words.as_bytes().to_vec())
    }

    fn decrypt(&self, bytes: &[u8]) -> Result<String> {
        Ok(String::from_utf8_lossy(bytes).into_owned())
    }
}

struct Pc {
    folder: TempDir,
    internet: Internet,
    activity: Arc<ActivityLog>,
    gate: Arc<NetworkGate>,
    clock: TestClock,
    accounts: Arc<Accounts>,
    own: Arc<OwnFiles>,
    library: Arc<Library>,
    collections: Arc<Collections>,
    downloads: Downloads,
    unlocks: Unlocks,
    shop: Arc<Shop>,
    wishes: WishBook,
    news: News,
    games_news: GamesNews,
    guides: Guides,
    recaps: RecapBook,
    profiles: Profiles,
    updates: Updates,
}

fn pc(games: usize) -> Pc {
    let folder = tempfile::tempdir().unwrap();
    let steam = folder.path().join("steam");
    big_steam(&steam, games as u32);
    let db = Database::open(&folder.path().join("aether.db")).unwrap();
    // It refuses every request, but remembers that it was asked.
    let internet = Internet::new(|_| status(500));
    let (activity, gate) = internet.gate(&db);
    gate.set_online(false);
    let clock = TestClock::at("2026-12-31T12:00:00Z");
    let open = Opened::default().open();
    let settings = Arc::new(Settings::new(db.clone()));
    let own = Arc::new(OwnFiles::new(db.clone(), folder.path(), clock.clock()));
    let adapters: Adapters = Arc::new(vec![Arc::new(SteamAdapter::new(Box::new(move || Some(steam.clone())))), own.clone()]);
    let accounts = Arc::new(Accounts::new(db.clone(), Arc::clone(&gate), Arc::clone(&adapters), Box::new(Plain), clock.clock()));
    let library = Library::new(Arc::clone(&adapters), accounts.clone(), Arc::clone(&open), Box::new(|_| Ok(())));
    let library = Arc::new(library.timed_by(Sessions::new(db.clone(), clock.clock())).joined_by(Joins::new(db.clone())).noticed_by(Added::new(db.clone(), clock.clock())));
    let pictures = |host| Pictures::new(host, folder.path().join(format!("{host}-pictures")), Arc::clone(&gate));
    let mine = Arc::clone(&library);
    let shop = Arc::new(Shop::new(db.clone(), Arc::clone(&gate), &FEEDS, pictures("shop"), Box::new(move || mine.by_every_name()), Arc::clone(&open), clock.clock()));
    let collections = Arc::new(Collections::new(db.clone(), Arc::clone(&library)));
    let (shown, for_sale) = (Arc::clone(&collections), Arc::clone(&shop));
    let on_steam = Box::new(move |name: &str| for_sale.id_at(StoreId::Steam, name));
    let games_news = GamesNews::new(db.clone(), Arc::clone(&gate), pictures("game-news"), Box::new(move || shown.games_to_show()), on_steam, Arc::clone(&open), clock.clock());
    let found = Arc::clone(&library);
    let guides = Guides::new(Arc::clone(&gate), Arc::clone(&accounts), Box::new(move |game| found.copy_ids(game)), pictures("guide"), Arc::clone(&open), clock.clock());
    Pc {
        guides,
        wishes: WishBook::new(Arc::clone(&shop), Arc::clone(&settings)),
        news: News::new(db.clone(), Arc::clone(&gate), &NEWS, pictures("news"), Arc::clone(&open), clock.clock()),
        recaps: RecapBook::new(db.clone(), Arc::clone(&library), clock.clock()),
        profiles: Profiles::new(db.clone(), Arc::clone(&settings), Arc::clone(&library), folder.path(), clock.clock()),
        updates: Updates::new(7, Arc::clone(&gate), settings, folder.path().join("update"), Box::new(|_| Ok(())), clock.clock()),
        unlocks: Unlocks::new(Arc::clone(&adapters), Arc::clone(&library), accounts.clone(), clock.clock()),
        downloads: Downloads::new(adapters, open),
        folder,
        internet,
        activity,
        gate,
        clock,
        accounts,
        own,
        library,
        collections,
        shop,
        games_news,
    }
}

type Step = (&'static str, Box<dyn Fn(&Pc)>);

fn step(name: &'static str, run: impl Fn(&Pc) + 'static) -> Step {
    (name, Box::new(run))
}

/// Everything that asks a site for something while Online.
fn asking() -> Vec<Step> {
    vec![
        step("connecting an account", |pc| drop(pc.accounts.connect(StoreId::Steam, KEY, None))),
        step("checking accounts", |pc| drop(pc.accounts.refresh(true))),
        step("checking accounts by itself", |pc| drop(pc.accounts.refresh(false))),
        step("loading the Store", |pc| drop(pc.shop.load(true))),
        step("searching the Store", |pc| drop(pc.shop.search("made up"))),
        step("looking for a tag", |pc| drop(pc.shop.tagged(&[&tags::TAGS[0]], &STORES, false))),
        step("looking for a maker", |pc| drop(pc.shop.made_by("Made-up maker", false))),
        step("checking the wishlist", |pc| drop(pc.wishes.check(true))),
        step("looking at prices by itself", |pc| drop(pc.wishes.look(|| false))),
        step("loading sales", |pc| drop(pc.news.load(true))),
        step("loading news about games", |pc| drop(pc.games_news.load(true))),
        step("looking for guides", |pc| {
            pc.library.scan();
            drop(pc.guides.list("steam:10", ""));
        }),
        step("checking for an update", |pc| drop(pc.updates.check(true))),
        step("checking for an update by itself", |pc| drop(pc.updates.check(false))),
        step("downloading a picture", |pc| {
            let shown = pc.shop.pictures().show("https://shared.akamai.steamstatic.com/made-up.jpg");
            pc.shop.pictures().file(&shown);
        }),
    ]
}

/// What Aether does on this PC alone, whether or not it is Online.
fn staying() -> Vec<Step> {
    vec![
        step("scanning the library", |pc| assert_eq!(pc.library.scan().games.len(), GAMES)),
        step("reading the library", |pc| drop(pc.library.get())),
        step("looking for open games", |pc| {
            let programs: Vec<Running> = (1..=200).map(|number| Running { file: pc.folder.path().join(format!("steam/steamapps/common/Game {number}/game.exe")), started: None }).collect();
            assert_eq!(pc.library.look_at(&programs[..1]).len(), 1);
            assert_eq!(pc.library.running(&programs).len(), 200);
        }),
        step("looking for unlocked achievements", |pc| drop(pc.unlocks.look())),
        step("looking for unlocked achievements again", |pc| drop(pc.unlocks.look())),
        step("looking for downloads", |pc| drop(pc.downloads.get())),
        step("opening a game’s page", |pc| assert_eq!(pc.library.details("steam:10", None).achievements.map(|all| all.len()), Some(40))),
        step("playing a game", |pc| assert!(pc.library.play("steam:10", None).ok)),
        step("adding, playing and removing a file", |pc| {
            write(pc.folder.path(), "itch/Moth.exe", "MZ made up");
            let picked = pc.library.look_up(pc.own.pick(&pc.folder.path().join("itch/Moth.exe")).unwrap());
            let choice = OwnChoice { name: picked.name, kind: GameKind::Game, options: String::new(), cover: OwnCover::Plain };
            let added = pc.library.after_own(pc.own.add(picked.pick, &choice)).game.unwrap();
            assert!(pc.library.play(&added, None).ok);
            let id = pc.library.own_file(&added).unwrap();
            assert_eq!(pc.library.after_own(pc.own.set_removed(id, true)).library.games.len(), GAMES);
        }),
        step("reading tags", |pc| drop(pc.shop.add_tags(pc.library.names_and_tags()))),
        step("reading who made each game", |pc| drop(headings(pc.shop.add_makers(pc.library.names_and_makers())))),
        step("reading collections", |pc| drop(pc.collections.get())),
        step("hiding every game", |pc| {
            let all: Vec<String> = pc.library.get().games.into_iter().map(|game| game.id).collect();
            pc.collections.set_hidden(&all, true);
            pc.collections.set_hidden(&all, false);
        }),
        step("reading the profile", |pc| drop(pc.profiles.get())),
        step("reading every achievement", |pc| drop(pc.profiles.achievements())),
        step("reading Nimbus’s room", |pc| drop(pc.profiles.room())),
        step("reading the week", |pc| drop(pc.recaps.week())),
        step("reading recaps", |pc| drop(pc.recaps.list())),
        step("reading a game’s days", |pc| drop(pc.recaps.play_days("steam:10"))),
        step("reading the saved Store", |pc| drop((pc.shop.get(), pc.wishes.get(), pc.news.get(), pc.games_news.get()))),
    ]
}

#[test]
fn a_whole_session_while_offline_asks_no_site_for_anything() {
    let pc = pc(GAMES);
    // An account is connected first, so there is one to check again.
    pc.gate.set_online(true);
    pc.internet.reply(|_| json(value!({ "response": { "game_count": 1, "games": [{ "appid": 10, "name": "Made-up game 1", "playtime_forever": 700 }] } })));
    assert!(pc.accounts.connect(StoreId::Steam, KEY, None).ok);
    pc.internet.reply(|_| status(500));
    pc.gate.set_online(false);
    let listed = pc.activity.list().len();
    let used = |name: &str, run: &dyn Fn(&Pc)| {
        pc.internet.forget();
        run(&pc);
        (name.to_owned(), pc.internet.count())
    };
    let all: Vec<Step> = staying().into_iter().chain(asking()).collect();
    for round in 0..3 {
        for (name, run) in &all {
            assert_eq!(used(name, run), ((*name).to_owned(), 0), "while Offline, round {round}");
        }
        // Long enough for everything Aether checks by itself to be due again.
        pc.clock.forward(24 * HOUR);
    }
    assert_eq!(pc.activity.list().len(), listed);

    // The same steps do ask once it is Online, so the check above means something.
    pc.gate.set_online(true);
    for (name, run) in &asking() {
        pc.clock.forward(24 * HOUR);
        assert!(used(name, run).1 > 0, "{name} should ask a site while Online");
    }
    for (name, run) in &staying() {
        assert_eq!(used(name, run).1, 0, "{name} should never ask a site");
    }

    // Going Offline again stops all of it at once.
    pc.gate.set_online(false);
    pc.clock.forward(24 * HOUR);
    for (name, run) in &all {
        assert_eq!(used(name, run).1, 0, "{name}, after going Offline");
    }
}

/// The limits are far above what each step takes, so this only fails if something becomes much slower with many games.
/// To see the times, run it with `-- --nocapture`.
#[test]
fn stays_quick_with_a_thousand_games() {
    let pc = pc(GAMES);
    for (name, run) in &staying() {
        let start = Instant::now();
        run(&pc);
        let took = start.elapsed();
        println!("{took:>12.1?}  {name}");
        assert!(took < Duration::from_secs(10), "{name} took {took:?}");
    }
}
