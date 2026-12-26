mod common;

use std::sync::{Arc, Mutex, mpsc};

use aether_core::accounts::{Accounts, KEEP_FOR, TRY_AGAIN};
use aether_core::carry_over::carry_over;
use aether_core::database::Database;
use aether_core::library::{Library, OwnedGames};
use aether_core::net::{ActivityLog, NetworkGate};
use aether_core::settings::Settings;
use aether_core::shared::{AccountState, StoreAccount, StoreId};
use aether_core::stores::steam::SteamAdapter;
use aether_core::stores::{Program, StoreAdapter};
use aether_core::testing::{library_list, local_config, manifest, write, write_app_info};
use aether_core::vault::Vault;
use aether_core::{Error, Result};
use common::{Internet, LOST, Opened, TestClock, bytes, json, status};
use serde_json::{Value, json as value};
use tempfile::TempDir;

// Made up. No real key or account is used here.
const KEY: &str = "0123456789ABCDEF0123456789ABCDEF";
const STEAM_ID: &str = "76561197960265738";

/// Turns words round, so a test can tell whether they were saved as they are.
struct Backwards;

impl Vault for Backwards {
    fn encrypt(&self, words: &str) -> Result<Vec<u8>> {
        Ok(words.bytes().rev().collect())
    }

    fn decrypt(&self, bytes: &[u8]) -> Result<String> {
        Ok(bytes.iter().rev().map(|byte| char::from(*byte)).collect())
    }
}

struct Broken;

impl Vault for Broken {
    fn encrypt(&self, _: &str) -> Result<Vec<u8>> {
        Err(Error::Other(KEY))
    }

    fn decrypt(&self, _: &[u8]) -> Result<String> {
        Err(Error::Other(KEY))
    }
}

fn answer(games: Value) -> Result<aether_core::net::Answer> {
    json(value!({ "response": { "game_count": games.as_array().unwrap().len(), "games": games } }))
}

fn games() -> Value {
    value!([
        { "appid": 20, "name": "Installed one", "playtime_forever": 500, "rtime_last_played": 1766000000 },
        { "appid": 30, "name": "Not installed", "playtime_forever": 90, "playtime_2weeks": 30, "rtime_last_played": 1766000000 },
        { "appid": 40, "name": "An old one", "playtime_forever": 60, "rtime_last_played": 86400 },
        { "appid": 50, "name": "A tool", "playtime_forever": 0 },
    ])
}

struct Setup {
    folder: TempDir,
    db: Database,
    activity: Arc<ActivityLog>,
    internet: Internet,
    gate: Arc<NetworkGate>,
    accounts: Arc<Accounts>,
    library: Library,
    opened: Opened,
    clock: TestClock,
}

fn set_up_with(vault: Box<dyn Vault>, signed_in: bool) -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let steam = folder.path().join("steam");
    write(&steam, "steamapps/libraryfolders.vdf", library_list(&[steam.to_str().unwrap()]));
    write(&steam, "steamapps/appmanifest_20.acf", manifest(20, "Installed one", &[]));
    write_app_info(&steam, 50, "Tool");
    if signed_in {
        write(&steam, "userdata/10/config/localconfig.vdf", local_config(&[("20", &[("Playtime", "700"), ("LastPlayed", "1766100000")])]));
    }
    let db = Database::open(&folder.path().join("aether.db")).unwrap();
    let internet = Internet::new(|_| answer(games()));
    let (activity, gate) = internet.gate(&db);
    let clock = TestClock::at("2026-12-24T12:00:00Z");
    let adapters: aether_core::library::Adapters = Arc::new(vec![Arc::new(SteamAdapter::new(Box::new(move || Some(steam.clone()))))]);
    let accounts = Arc::new(Accounts::new(db.clone(), Arc::clone(&gate), Arc::clone(&adapters), vault, clock.clock()));
    let opened = Opened::default();
    let library = Library::new(adapters, accounts.clone(), opened.open(), Box::new(|_| Ok(())));
    Setup { folder, db, activity, internet, gate, accounts, library, opened, clock }
}

fn set_up() -> Setup {
    set_up_with(Box::new(Backwards), true)
}

impl Setup {
    fn steam(&self) -> StoreAccount {
        self.accounts.list().remove(0)
    }

    fn connect(&self) {
        assert!(self.accounts.connect(StoreId::Steam, KEY).ok);
    }

    fn names(&self) -> Vec<String> {
        self.library.scan().games.into_iter().map(|game| game.name).collect()
    }
}

#[test]
fn shows_games_that_arent_installed_next_to_the_ones_that_are_each_once() {
    let setup = set_up();
    assert_eq!(setup.names(), ["Installed one"]);
    let result = setup.accounts.connect(StoreId::Steam, &format!(" {}\n", KEY.to_lowercase()));
    assert_eq!((result.ok, result.message.as_str()), (true, "Steam is connected. 4 games found in your account."));
    let games = setup.library.scan().games;
    let short: Vec<_> = games.iter().map(|game| (game.name.as_str(), game.installed, game.minutes_played)).collect();
    // This PC's own record is newer than the account's.
    assert_eq!(short, [("Installed one", true, Some(700)), ("Not installed", false, Some(90)), ("An old one", false, Some(60))]);
    // Steam gives 1970 for games played before it kept dates.
    assert_eq!((&games[2].last_played, games[1].minutes_two_weeks), (&None, Some(30)));
}

#[test]
fn sends_the_key_only_to_steam_in_a_header_and_never_shows_or_saves_it_as_it_is() {
    let setup = set_up();
    setup.connect();
    let (url, headers) = setup.internet.sent.lock().unwrap()[0].clone();
    assert_eq!(url.host_str(), Some("api.steampowered.com"));
    assert!(url.query_pairs().any(|(name, value)| name == "steamid" && value == STEAM_ID));
    assert!(!url.as_str().contains(KEY));
    assert_eq!(headers, [("x-webapi-key", KEY.to_owned())]);
    let list = setup.activity.list();
    assert_eq!((list[0].reason.as_str(), list[0].address.as_str()), ("Checked your Steam games", "api.steampowered.com"));
    assert!(!serde_json::to_string(&(list, setup.accounts.list())).unwrap().contains(KEY));
    let file = std::fs::read(setup.folder.path().join("aether.db")).unwrap();
    let holds = |words: &[u8]| file.windows(words.len()).any(|part| part == words);
    assert!(!holds(KEY.as_bytes()) && holds(&Backwards.encrypt(KEY).unwrap()));
}

#[test]
fn refuses_something_that_cant_be_a_key_without_connecting_or_repeating_it() {
    let setup = set_up();
    let result = setup.accounts.connect(StoreId::Steam, "my-password-123");
    assert!(!result.ok && !result.message.contains("my-password"));
    assert_eq!(setup.internet.count(), 0);
}

#[test]
fn explains_each_refusal_and_saves_nothing() {
    type Refusal = (fn() -> Result<aether_core::net::Answer>, &'static str);
    let cases: [Refusal; 6] = [
        (|| status(401), "didn’t accept"),
        (|| status(429), "slow down"),
        (|| status(500), "Try again later"),
        (|| json(value!({ "response": {} })), "same account"),
        (|| bytes("<html>"), "didn’t share"),
        (|| Err(Error::Other(KEY)), "couldn’t be reached"),
    ];
    for (reply, words) in cases {
        let setup = set_up();
        setup.internet.reply(move |_| reply());
        let result = setup.accounts.connect(StoreId::Steam, KEY);
        assert!(!result.ok && result.message.contains(words) && !result.message.contains(KEY), "{}", result.message);
        assert_eq!(setup.steam().state, AccountState::Ready);
    }
}

#[test]
fn accepts_an_account_with_no_games_and_skips_damaged_entries() {
    let setup = set_up();
    setup.internet.reply(|_| answer(value!([])));
    setup.connect();
    setup.internet.reply(|_| {
        answer(value!([{ "appid": "x", "name": "Bad" }, { "appid": 30 }, { "appid": -1, "name": "Bad" }, null, { "appid": 31, "name": "Good", "playtime_forever": "lots" }]))
    });
    setup.connect();
    let owned = setup.accounts.owned(StoreId::Steam);
    assert_eq!((owned.len(), owned[0].store_id.as_str(), owned[0].minutes_played, owned[0].minutes_two_weeks), (1, "31", None, None));
}

#[test]
fn saves_nothing_if_windows_cant_encrypt_the_key_or_nobody_is_signed_in_to_steam() {
    let setup = set_up_with(Box::new(Broken), true);
    let result = setup.accounts.connect(StoreId::Steam, KEY);
    assert!(!result.ok && !result.message.contains(KEY));
    assert_eq!(setup.steam().state, AccountState::Ready);

    let setup = set_up_with(Box::new(Backwards), false);
    assert!(setup.accounts.connect(StoreId::Steam, KEY).message.contains("Open Steam"));
    assert_eq!(setup.internet.count(), 0);
}

#[test]
fn has_no_way_to_connect_the_other_stores() {
    let setup = set_up();
    assert!(!setup.accounts.connect(StoreId::Epic, KEY).ok);
    use AccountState::{Ready, Unavailable};
    assert_eq!(setup.accounts.list().iter().map(|account| account.state).collect::<Vec<_>>(), [Ready, Unavailable, Unavailable, Unavailable]);
}

#[test]
fn makes_no_request_while_offline_and_still_shows_the_saved_list() {
    let setup = set_up();
    setup.connect();
    setup.gate.set_online(false);
    setup.internet.forget();
    assert!(setup.accounts.connect(StoreId::Steam, KEY).message.contains("Offline"));
    let check = setup.accounts.refresh(true);
    assert_eq!((check.checked, check.ok, setup.internet.count()), (false, true, 0));
    assert_eq!(setup.names().len(), 3);
}

#[test]
fn checks_again_after_a_few_hours_unless_the_owner_asks() {
    let setup = set_up();
    setup.connect();
    assert!(!setup.accounts.refresh(false).checked);
    assert!(setup.accounts.refresh(true).checked);
    setup.clock.forward(KEEP_FOR);
    assert!(setup.accounts.refresh(false).checked);
    assert_eq!(setup.internet.count(), 3);
}

#[test]
fn keeps_the_old_list_when_steam_fails_and_leaves_it_alone_for_a_while() {
    let setup = set_up();
    setup.connect();
    setup.clock.forward(KEEP_FOR);
    setup.internet.reply(|_| Err(LOST));
    setup.accounts.refresh(false);
    assert_eq!(setup.steam().state, AccountState::Connected);
    assert!(setup.steam().problem.unwrap().contains("couldn’t be reached"));
    assert_eq!(setup.accounts.owned(StoreId::Steam).len(), 4);
    setup.accounts.refresh(false);
    assert_eq!(setup.internet.count(), 2);
    setup.clock.forward(TRY_AGAIN);
    setup.internet.reply(|_| answer(games()));
    setup.accounts.refresh(false);
    assert_eq!(setup.steam().problem, None);
}

#[test]
fn disconnecting_deletes_the_key_and_list_hides_every_game_and_can_bring_back_the_installed_ones() {
    let setup = set_up();
    setup.connect();
    assert!(setup.accounts.disconnect(StoreId::Steam).ok);
    let left: i64 = setup.db.with(|db| db.query_row("SELECT (SELECT count(*) FROM account) + (SELECT count(*) FROM owned)", [], |row| row.get(0))).unwrap();
    assert_eq!(left, 0);
    let file = std::fs::read(setup.folder.path().join("aether.db")).unwrap();
    let secret = Backwards.encrypt(KEY).unwrap();
    assert!(!file.windows(secret.len()).any(|part| part == secret));
    assert_eq!((setup.names().len(), setup.library.get().stores_hidden), (0, vec![StoreId::Steam]));
    setup.accounts.show_installed(StoreId::Steam);
    assert_eq!(setup.names(), ["Installed one"]);
    assert!(setup.opened.list().is_empty());
}

#[test]
fn stays_disconnected_if_a_check_was_still_running() {
    let setup = set_up();
    setup.connect();
    let (asked, was_asked) = mpsc::channel();
    let (go, wait) = mpsc::channel::<()>();
    let wait = Mutex::new(wait);
    setup.internet.reply(move |_| {
        asked.send(()).unwrap();
        wait.lock().unwrap().recv().unwrap();
        answer(games())
    });
    let accounts = Arc::clone(&setup.accounts);
    let check = std::thread::spawn(move || accounts.refresh(true));
    was_asked.recv().unwrap();
    setup.accounts.disconnect(StoreId::Steam);
    go.send(()).unwrap();
    check.join().unwrap();
    assert!(setup.accounts.owned(StoreId::Steam).is_empty());
    assert_eq!(setup.steam().state, AccountState::Hidden);
}

#[test]
fn installs_only_owned_games_that_arent_installed_and_plays_only_ones_that_are() {
    let setup = set_up();
    setup.connect();
    setup.library.scan();
    assert_eq!(["steam:30", "steam:20", "steam:999"].map(|id| setup.library.install(id).ok), [true, false, false]);
    assert_eq!(["steam:30", "steam:20"].map(|id| setup.library.play(id, None).ok), [false, true]);
    assert_eq!(setup.opened.list(), ["steam://install/30", "steam://rungameid/20"]);
}

#[test]
fn asks_steam_itself_to_install_so_that_its_main_window_stays_closed() {
    let folder = tempfile::tempdir().unwrap();
    let steam = folder.path().to_owned();
    let adapter = SteamAdapter::new(Box::new(move || Some(steam.clone())));
    assert_eq!(adapter.install_program("30"), None);
    write(folder.path(), "steam.exe", "");
    let options = ["-silent", "--", "steam://install/30"].map(String::from).to_vec();
    assert_eq!(adapter.install_program("30"), Some(Program { file: folder.path().join("steam.exe"), options, folder: Some(folder.path().to_owned()) }));
    assert_eq!(adapter.install_program("30 -shutdown"), None);
}

#[test]
fn installs_through_steam_itself_or_its_address_if_that_doesnt_start() {
    for (starts, addresses) in [(true, &[][..]), (false, &["steam://install/30"][..])] {
        let setup = set_up();
        write(&setup.folder.path().join("steam"), "steam.exe", "");
        setup.connect();
        let steam = setup.folder.path().join("steam");
        let adapters: aether_core::library::Adapters = Arc::new(vec![Arc::new(SteamAdapter::new(Box::new(move || Some(steam.clone()))))]);
        let started = Arc::new(Mutex::new(Vec::new()));
        let list = Arc::clone(&started);
        let start = Box::new(move |program: &Program| {
            list.lock().unwrap().push(program.options.join(" "));
            if starts { Ok(()) } else { Err(Error::Missing) }
        });
        let library = Library::new(adapters, setup.accounts.clone(), setup.opened.open(), start);
        library.scan();
        assert!(library.install("steam:30").ok);
        assert_eq!(*started.lock().unwrap(), ["-silent -- steam://install/30"]);
        assert_eq!(setup.opened.list(), addresses);
    }
}

mod carrying_over {
    use super::*;

    /// How the older version saved a key, in this test.
    fn read_old(bytes: &[u8]) -> Result<String> {
        String::from_utf8(bytes.strip_prefix(b"old:").ok_or(LOST)?.to_vec()).map_err(|_| LOST)
    }

    fn older(secret: &[u8]) -> Setup {
        let setup = set_up();
        setup.connect();
        Settings::new(setup.db.clone()).save_zoom(125);
        Settings::new(setup.db.clone()).save_online(false);
        setup.db.with(|db| db.execute("UPDATE account SET secret = ?", [secret])).unwrap();
        setup
    }

    #[test]
    fn brings_over_the_owners_choices_and_steam_connection_once() {
        let setup = older(&[b"old:", KEY.as_bytes()].concat());
        let before = std::fs::read(setup.folder.path().join("aether.db")).unwrap();
        let newer = tempfile::tempdir().unwrap();
        let folder = newer.path().join("new");
        assert_eq!(carry_over(setup.folder.path(), &folder, &read_old, &Backwards), Ok(true));
        assert_eq!(std::fs::read(setup.folder.path().join("aether.db")).unwrap(), before);

        let db = Database::open(&folder.join("aether.db")).unwrap();
        let settings = Settings::new(db.clone());
        assert_eq!((settings.zoom(), settings.online()), (125, false));
        let secret: Vec<u8> = db.with(|db| db.query_row("SELECT secret FROM account", [], |row| row.get(0))).unwrap();
        assert_eq!(Backwards.decrypt(&secret).unwrap(), KEY);
        let owned: i64 = db.with(|db| db.query_row("SELECT count(*) FROM owned", [], |row| row.get(0))).unwrap();
        assert_eq!(owned, 4);

        settings.save_zoom(150);
        assert_eq!(carry_over(setup.folder.path(), &folder, &read_old, &Backwards), Ok(false));
        assert_eq!(Settings::new(db).zoom(), 150);
    }

    #[test]
    fn leaves_out_a_key_it_cant_read_and_keeps_the_rest() {
        let setup = older(b"something else");
        let newer = tempfile::tempdir().unwrap();
        assert_eq!(carry_over(setup.folder.path(), newer.path(), &read_old, &Backwards), Ok(true));
        let db = Database::open(&newer.path().join("aether.db")).unwrap();
        let left: i64 = db.with(|db| db.query_row("SELECT (SELECT count(*) FROM account) + (SELECT count(*) FROM owned)", [], |row| row.get(0))).unwrap();
        assert_eq!((left, Settings::new(db).zoom()), (0, 125));
    }

    #[test]
    fn starts_fresh_when_there_is_nothing_to_bring_or_it_is_damaged() {
        let (older, newer) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        assert_eq!(carry_over(older.path(), newer.path(), &read_old, &Backwards), Ok(false));
        write(older.path(), "aether.db", "This is not a database. ".repeat(100));
        assert!(carry_over(older.path(), newer.path(), &read_old, &Backwards).is_err());
        assert_eq!(std::fs::read_dir(newer.path()).unwrap().count(), 0);
    }
}

#[test]
fn only_a_store_with_an_account_to_connect_can_be_missing_one() {
    let setup = set_up();
    assert!(setup.accounts.is_missing(StoreId::Steam) && !setup.accounts.is_missing(StoreId::Gog));
    setup.connect();
    assert!(!setup.accounts.is_missing(StoreId::Steam));
    setup.accounts.disconnect(StoreId::Steam);
    assert!(setup.accounts.is_missing(StoreId::Steam));
}
