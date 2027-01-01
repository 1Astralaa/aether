mod common;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use aether_core::downloads::Downloads;
use aether_core::library::{ART, Adapters, Library, OwnedBy, OwnedGames};
use aether_core::makers::Makers;
use aether_core::shared::{Achievement, DownloadStatus, GameDetails, GameKind, StoreId};
use aether_core::stores::epic::{EpicAdapter, EpicFolders};
use aether_core::stores::gog::{GogAdapter, split_options};
use aether_core::stores::registry::RegistryKey;
use aether_core::stores::steam::{SteamAdapter, sha1_hex};
use aether_core::stores::xbox::{XboxAdapter, attribute, family_name};
use aether_core::stores::{FoundDownload, FoundGame, Program, StoreAdapter, StoreScan, Uninstaller};
use aether_core::testing::{library_list, manifest, write};
use aether_core::{Error, Result};
use common::Opened;
use serde_json::{Value, json};
use tempfile::{TempDir, tempdir};

// Made-up records in each store's layout. None of this comes from a real PC.

const PICTURE: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const ITEM: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

fn with(mut value: Value, over: Value) -> Value {
    value.as_object_mut().unwrap().extend(over.as_object().unwrap().clone());
    value
}

struct Epic {
    current: TempDir,
    dir: TempDir,
    adapter: EpicAdapter,
}

fn item() -> Value {
    json!({ "title": "Test Game®", "categories": [{ "path": "games" }, { "path": "applications" }], "mainGameItem": null, "developer": "A Maker", "keyImages": [{ "type": "DieselGameBox", "md5": PICTURE }] })
}

/// A launcher with a line for each of these changes to one installation, and anything else on the end.
fn epic(changes: &[Value], rest: &str, item: Option<Value>) -> Epic {
    let (current, dir) = (tempdir().unwrap(), tempdir().unwrap());
    write(dir.path(), "Bin/Game.exe", "");
    let one = json!({ "installationId": "one", "complete": true, "dir": dir.path(), "platform": "Windows", "namespace": "space", "itemId": ITEM, "artifactId": "TestApp", "launchExecutable": "Bin/Game.exe" });
    let lines: String = changes.iter().map(|over| format!("{}\n", with(one.clone(), over.clone()))).collect();
    write(current.path(), "installations.jsonl", format!("{{\"version\":1}}\n{lines}{rest}"));
    if let Some(item) = item {
        write(current.path(), "cache/prod/catalog-cache.json", json!({ "items": { ITEM: { "item": item } } }).to_string());
    }
    write(current.path(), &format!("images/{PICTURE}.jpg"), "");
    let adapter = EpicAdapter::new(EpicFolders { current: Some(current.path().to_owned()), older: None });
    Epic { current, dir, adapter }
}

#[test]
fn epic_finds_a_game_with_its_name_and_picture_and_starts_it_through_epic() {
    let epic = epic(&[json!({})], "", Some(item()));
    let scan = epic.adapter.scan().unwrap();
    assert!(scan.found && scan.problems.is_empty());
    let cover_file = Some(epic.current.path().join("images").join(format!("{PICTURE}.jpg")));
    assert_eq!(scan.games, [FoundGame { cover_file, folder: Some(epic.dir.path().to_owned()), makers: Makers { developers: vec!["A Maker".into()], publishers: vec![] }, ..FoundGame::new("TestApp", "Test Game®", GameKind::Game) }]);
    let address = format!("com.epicgames.launcher://apps/space%3A{ITEM}%3ATestApp?action=launch&silent=true");
    assert_eq!(epic.adapter.launch_address("TestApp"), Some(Ok(address)));
    assert!(epic.adapter.launch_address("Other").unwrap().is_err());
}

/// What Epic writes each time it looks for updates. The first was checked against a real log. The second follows
/// github.com/Zyhloh/Unofficial-EGL-Documentation, because there was no update to see it with.
fn epic_looked(said: &str, versions: &str) -> String {
    format!("2027-01-01T01:54:08.185180Z DEBUG eglv2_lib::download::manager::update_check: src\\update_check.rs:978: {said} category=Download.UpdateCheck app_id=space:{ITEM}:TestApp {versions}build_label=Live\n")
}

#[test]
fn epic_says_when_a_game_has_an_update_until_it_has_gone_in() {
    let waiting = |installed: &str, log: &str| {
        let epic = epic(&[json!({ "version": "1.0 old" }), json!({ "version": installed })], "", None);
        write(epic.current.path(), "logs/EpicGamesLauncher_2027-01-01_01-00-00.log", log);
        epic.adapter.waiting_updates()
    };
    let none = epic_looked("Update check: remote build version matches installed (no update)", "installed_version=1.0 available_version=1.0 ");
    let found = epic_looked("Update available", "installed_version=1.0 available_version=2.0 beta ");
    assert_eq!(waiting("1.0", ""), [""; 0]);
    assert_eq!(waiting("1.0", &none), [""; 0]);
    assert_eq!(waiting("1.0", &(none.clone() + &found)), ["TestApp"]);
    assert_eq!(waiting("2.0 beta", &found), [""; 0], "it has gone in since");
    assert_eq!(waiting("1.0", &(found + &none)), [""; 0], "Epic took it back");
    assert_eq!(waiting("1.0", &epic_looked("Update available", "")), ["TestApp"], "without saying which version");
    assert_eq!(waiting("1.0", &epic_looked("Something new", "available_version=Some(\"2.0\") installed_version=Some(\"1.0\") ")), ["TestApp"]);
}

#[test]
fn epic_only_lists_updates_for_games_that_are_installed() {
    let epic = epic(&[json!({ "artifactId": "Other" })], "", None);
    write(epic.current.path(), "logs/EpicGamesLauncher_2027-01-01_01-00-00.log", epic_looked("Update available", ""));
    assert_eq!(epic.adapter.waiting_updates(), [""; 0]);
}

#[test]
fn epic_shows_the_wide_picture_once_it_is_saved_and_the_tall_one_until_then() {
    let address = "https://pictures.example/wide";
    let images = json!([{ "type": "Featured", "md5": PICTURE }, { "type": "DieselGameBoxTall", "md5": PICTURE.to_uppercase() }, { "type": "DieselGameBox", "url": address, "md5": "c".repeat(32) }]);
    let epic = epic(&[json!({})], "", Some(with(item(), json!({ "keyImages": images }))));
    let cover = || epic.adapter.scan().unwrap().games.remove(0).cover_file;
    let images = epic.current.path().join("images");
    assert_eq!(cover(), Some(images.join(format!("{PICTURE}.jpg"))));

    // Epic names these after the SHA-1 of the address.
    let wide = format!("heroes/{}.jpg", sha1_hex(address));
    write(&images, &wide, "");
    assert_eq!(cover(), Some(images.join(wide)));
}

#[test]
fn epic_has_no_picture_when_none_of_the_right_kind_is_saved() {
    for images in [json!([{ "type": "Featured", "md5": PICTURE }]), json!([{ "type": "DieselGameBox", "url": "../x", "md5": "../x" }]), json!([])] {
        let epic = epic(&[json!({})], "", Some(with(item(), json!({ "keyImages": images }))));
        assert_eq!(epic.adapter.scan().unwrap().games[0].cover_file, None);
    }
}

#[test]
fn epic_uses_the_last_line_about_a_game_and_keeps_one_that_is_being_updated() {
    let epic = epic(&[json!({ "artifactId": "Old" }), json!({ "complete": false })], "", Some(item()));
    let ids: Vec<_> = epic.adapter.scan().unwrap().games.into_iter().map(|game| game.store_id).collect();
    assert_eq!(ids, ["TestApp"]);
}

#[test]
fn epic_leaves_out_what_isnt_a_game_here_or_isnt_safe() {
    for over in [
        json!({ "parentInstallationId": "two" }),
        json!({ "launchExecutable": "Bin/Gone.exe" }),
        json!({ "launchExecutable": "../../Game.exe" }),
        json!({ "dir": "//server/game" }),
        json!({ "artifactId": "App?action=other" }),
        json!({ "itemId": null }),
    ] {
        assert!(epic(std::slice::from_ref(&over), "", Some(item())).adapter.scan().unwrap().games.is_empty(), "{over}");
    }
}

#[test]
fn epic_copes_without_its_catalogue_and_with_a_damaged_list() {
    let nameless = epic(&[json!({})], "", None);
    let game = nameless.adapter.scan().unwrap().games.remove(0);
    assert_eq!((game.name.as_str(), game.cover_file), (nameless.dir.path().file_name().unwrap().to_str().unwrap(), None));

    let engine = json!({ "title": "Engine", "categories": [{ "path": "engines" }] });
    assert_eq!(epic(&[json!({})], "", Some(engine)).adapter.scan().unwrap().games[0].kind, GameKind::App);

    let damaged = epic(&[json!({})], "{\"installationId\": \"tw", Some(item())).adapter.scan().unwrap();
    assert_eq!((damaged.games.len(), damaged.problems.len()), (1, 1));
    assert!(damaged.problems[0].contains("damaged"));

    let nowhere = Some(nameless.dir.path().join("nothing"));
    assert_eq!(EpicAdapter::new(EpicFolders { current: nowhere.clone(), older: nowhere }).scan().unwrap(), StoreScan::default());
}

/// An entry in the list Epic's launcher keeps of everything the owner has.
fn owned(app: &str, over: Value) -> Value {
    with(json!({ "appId": { "namespaceId": "space", "itemId": format!("item-{app}"), "appName": app }, "recordType": "APPLICATION", "title": format!("Game {app}"), "owned": true }), over)
}

fn library(folder: &Path, account: &str, cached_at: u64, items: &[Value]) {
    write(folder, &format!("cache/prod/account/{account}/library-cache.json"), json!({ "items": items, "cachedAt": cached_at, "schemaVersion": 4 }).to_string());
}

#[test]
fn epic_adds_the_games_the_owner_has_but_hasnt_installed() {
    let epic = epic(&[json!({})], "", None);
    let folder = epic.current.path();
    let tool = json!({ "title": "Tool", "categories": [{ "path": "engines" }], "mainGameItem": null });
    let extra = json!({ "title": "Extra", "mainGameItem": { "id": "item-a" } });
    let about = with(item(), json!({ "title": "Another name" }));
    write(folder, "cache/prod/catalog-cache.json", json!({ "items": { "item-a": { "item": about }, "item-tool": { "item": tool }, "item-extra": { "item": extra } } }).to_string());
    library(folder, "me", 2, &[owned("TestApp", json!({})), owned("a", json!({})), owned("tool", json!({})), owned("extra", json!({})), owned("gone", json!({ "owned": false })), owned("unknown", json!({}))]);
    // Someone else who used Epic here before.
    library(folder, "them", 1, &[owned("theirs", json!({}))]);

    let scan = epic.adapter.scan().unwrap();
    assert!(scan.found && scan.whole && scan.problems.is_empty());
    // The installed one isn't listed twice.
    assert_eq!(scan.games.iter().map(|game| game.store_id.as_str()).collect::<Vec<_>>(), ["TestApp"]);
    let short: Vec<_> = scan.owned.iter().map(|game| (game.store_id.as_str(), game.name.as_str(), game.kind)).collect();
    assert_eq!(short, [("a", "Game a", GameKind::Game), ("tool", "Game tool", GameKind::App), ("unknown", "Game unknown", GameKind::Game)]);
    assert_eq!(scan.owned[0].cover_file, Some(folder.join("images").join(format!("{PICTURE}.jpg"))));
    assert_eq!((&scan.owned[0].makers.developers, &scan.owned[0].folder), (&vec!["A Maker".to_owned()], &None));
    assert_eq!(epic.adapter.install_address("a"), Some(Ok("com.epicgames.launcher://apps/space%3Aitem-a%3Aa?action=install".into())));
    assert!(epic.adapter.install_address("theirs").unwrap().is_err());
}

#[test]
fn epic_still_shows_installed_games_when_its_list_is_missing_damaged_or_changed() {
    let scan_with = |text: Option<String>| {
        let epic = epic(&[json!({})], "", Some(item()));
        if let Some(text) = text {
            write(epic.current.path(), "cache/prod/account/me/library-cache.json", text);
        }
        let scan = epic.adapter.scan().unwrap();
        assert_eq!((scan.games.len(), scan.whole), (1, false));
        (scan.owned.len(), scan.problems.len())
    };
    assert_eq!(scan_with(None), (0, 0), "an older launcher keeps no list");
    for changed in ["nonsense".to_owned(), "[]".into(), json!({ "games": [] }).to_string(), json!({ "items": [{ "id": 1 }] }).to_string()] {
        assert_eq!(scan_with(Some(changed.clone())), (0, 1), "{changed}");
    }
    // What could be read still shows, and nothing unsafe reaches an address.
    let unsafe_one = owned("b", json!({ "appId": { "namespaceId": "space", "itemId": "item", "appName": "b?action=other" } }));
    assert_eq!(scan_with(Some(json!({ "items": [owned("a", json!({})), unsafe_one] }).to_string())), (1, 1));
}

#[test]
fn an_epic_game_that_isnt_installed_is_a_card_with_install() {
    let epic = epic(&[json!({})], "", Some(item()));
    library(epic.current.path(), "me", 1, &[owned("TestApp", json!({})), owned("a", json!({}))]);
    let opened = Opened::default();
    let library = Library::new(Arc::new(vec![Arc::new(epic.adapter)]), Arc::new(NothingOwned), opened.open(), Box::new(|_| Ok(())));
    let scan = library.scan();
    let short: Vec<_> = scan.games.iter().map(|game| (game.id.as_str(), game.installed, &game.stores[..], game.installed_from.len())).collect();
    assert_eq!(short, [("epic:TestApp", true, &[StoreId::Epic][..], 1), ("epic:a", false, &[StoreId::Epic][..], 0)]);
    assert_eq!(scan.stores_whole, [StoreId::Epic]);
    assert!(!library.play("epic:a", None).ok && !library.install("epic:TestApp").ok && opened.list().is_empty());
    assert_eq!(library.install("epic:a").message, "Asked Epic to install Game a. Epic will ask where to put it.");
    assert_eq!(opened.list(), ["com.epicgames.launcher://apps/space%3Aitem-a%3Aa?action=install"]);
}

#[test]
fn reads_epics_older_launcher_without_add_ons_unfinished_or_damaged_ones() {
    let (older, dir) = (tempdir().unwrap(), tempdir().unwrap());
    write(dir.path(), "Game.exe", "");
    let one = json!({ "AppName": "App", "CatalogNamespace": "space", "CatalogItemId": ITEM, "DisplayName": "Older game", "InstallLocation": dir.path(), "LaunchExecutable": "Game.exe", "InstallSize": 5, "AppCategories": ["games"] });
    write(older.path(), "a.item", one.to_string());
    write(older.path(), "b.item", with(one.clone(), json!({ "AppName": "Extra", "MainGameAppName": "App" })).to_string());
    write(older.path(), "c.item", with(one, json!({ "AppName": "Partial", "bIsIncompleteInstall": true })).to_string());
    write(older.path(), "d.item", "nonsense");
    let scan = EpicAdapter::new(EpicFolders { current: None, older: Some(older.path().to_owned()) }).scan().unwrap();
    assert_eq!(scan.games, [FoundGame { size_bytes: Some(5), folder: Some(dir.path().to_owned()), ..FoundGame::new("App", "Older game", GameKind::Game) }]);
    assert!(scan.problems.len() == 1 && scan.problems[0].contains("d.item"));
}

fn key(name: &str, values: &[(&str, &str)]) -> RegistryKey {
    RegistryKey { name: name.into(), values: values.iter().map(|(name, value)| ((*name).to_owned(), (*value).to_owned())).collect() }
}

fn gog(keys: Vec<RegistryKey>) -> GogAdapter {
    GogAdapter::new(Box::new(move || Some(keys.clone())))
}

fn text(path: &Path) -> &str {
    path.to_str().unwrap()
}

#[test]
fn gog_finds_games_and_starts_them_without_gog_galaxy() {
    let dir = tempdir().unwrap();
    let path = text(dir.path());
    write(dir.path(), "bin/Game.exe", "");
    let tasks = json!([
        { "type": "URLTask", "link": "https://example.com" }, { "type": "FileTask", "path": "other.exe" },
        { "type": "FileTask", "isPrimary": true, "path": "bin\\Game.exe", "workingDir": "bin", "arguments": "-mode \"two words\"" },
    ]);
    write(dir.path(), "goggame-12.info", json!({ "gameId": "12", "name": "Test game", "playTasks": tasks }).to_string());
    let extra = key("13", &[("gameid", "13"), ("gamename", "Add-on"), ("path", path), ("dependson", "12")]);
    let adapter = gog(vec![key("12", &[("gameid", "12"), ("gamename", "Test game"), ("path", path)]), extra]);
    assert_eq!(adapter.scan().unwrap().games, [FoundGame { folder: Some(dir.path().to_owned()), ..FoundGame::new("12", "Test game", GameKind::Game) }]);
    let bin = dir.path().join("bin");
    assert_eq!(adapter.program("12"), Some(Ok(Program { file: bin.join("Game.exe"), options: vec!["-mode".into(), "two words".into()], folder: Some(bin) })));
    assert!(adapter.program("13").unwrap().is_err());
}

#[test]
fn gog_uses_the_registry_if_the_games_own_file_is_damaged() {
    let dir = tempdir().unwrap();
    write(dir.path(), "Game.exe", "");
    write(dir.path(), "goggame-12.info", "nonsense");
    let adapter = gog(vec![key("12", &[("gamename", "Test game"), ("path", text(dir.path())), ("exe", text(&dir.path().join("Game.exe")))])]);
    assert_eq!(adapter.scan().unwrap().games[0].name, "Test game");
    assert_eq!(adapter.program("12").unwrap().unwrap().options, Vec::<String>::new());
}

#[test]
fn gog_skips_a_game_that_points_outside_its_folder_and_says_so() {
    let dir = tempdir().unwrap();
    write(dir.path(), "goggame-12.info", json!({ "playTasks": [{ "type": "FileTask", "path": "../../evil.exe" }] }).to_string());
    let scan = gog(vec![key("12", &[("gamename", "Test game"), ("path", text(dir.path()))])]).scan().unwrap();
    assert!(scan.games.is_empty() && scan.problems.len() == 1 && scan.problems[0].contains("Test game"));
    assert_eq!(GogAdapter::new(Box::new(|| None)).scan().unwrap(), StoreScan::default());
}

#[test]
fn gog_only_runs_an_uninstaller_in_the_games_own_folder() {
    let dir = tempdir().unwrap();
    for file in ["game/Game.exe", "game/unins000.exe", "unins000.exe"] {
        write(dir.path(), file, "");
    }
    let game = dir.path().join("game");
    let uninstaller = |file: &str| {
        let adapter = gog(vec![key("12", &[("gamename", "Test game"), ("path", text(&game)), ("exe", "Game.exe"), ("uninstallcommand", file)])]);
        adapter.scan().unwrap();
        adapter.uninstaller("12")
    };
    let found = game.join("unins000.exe");
    let right = Some(Uninstaller::Program(Program { file: found.clone(), options: vec![], folder: Some(game.clone()) }));
    assert_eq!(uninstaller(text(&found)), right);
    assert_eq!(uninstaller(&format!("\"{}\"", text(&found))), right);
    for bad in [text(&dir.path().join("unins000.exe")), "../unins000.exe", "Game.exe", "unins001.exe", ""] {
        assert_eq!(uninstaller(bad), None, "{bad}");
    }
}

#[test]
fn asks_each_store_to_remove_its_own_copy() {
    let folder = tempdir().unwrap();
    let steam = folder.path().join("steam");
    write(&steam, "steamapps/libraryfolders.vdf", library_list(&[text(&steam)]));
    write(&steam, "steamapps/appmanifest_20.acf", manifest(20, "Test Game", &[]));
    let gog_folder = folder.path().join("gog");
    write(&gog_folder, "Game.exe", "");
    let gog = gog(vec![key("12", &[("gamename", "Another"), ("path", text(&gog_folder)), ("exe", "Game.exe")])]);
    let (_xbox_folder, xbox) = xbox("Salt", "Game");
    let epic = epic(&[json!({})], "", Some(item()));
    let opened = Opened::default();
    let adapters: Adapters = Arc::new(vec![Arc::new(SteamAdapter::new(Box::new(move || Some(steam.clone())))), Arc::new(epic.adapter), Arc::new(gog), Arc::new(xbox)]);
    let library = Library::new(adapters, Arc::new(NothingOwned), opened.open(), Box::new(|_| panic!("nothing here is a program")));
    let games = library.scan().games;
    let can: Vec<_> = games.iter().map(|game| (game.id.as_str(), &game.uninstall_from[..])).collect();
    assert_eq!(can, [("steam:20", &[StoreId::Steam, StoreId::Epic][..]), ("gog:12", &[]), ("xbox:Maker.TestGameTwo_0123456789abc", &[StoreId::Xbox])]);
    assert!(opened.list().is_empty(), "looking never removes anything");

    for (id, store) in [("steam:20", StoreId::Steam), ("steam:20", StoreId::Epic), ("xbox:Maker.TestGameTwo_0123456789abc", StoreId::Xbox)] {
        assert!(library.uninstall(id, store).ok);
    }
    let list = opened.list();
    assert_eq!((list[0].as_str(), list[2].as_str()), ("steam://uninstall/20", "ms-settings:appsfeatures-app?Maker.TestGameTwo_0123456789abc"));
    assert!(list[1].starts_with("com.epicgames.launcher://apps/") && list[1].ends_with("?action=uninstall"));
    for (id, store) in [("gog:12", StoreId::Gog), ("steam:20", StoreId::Gog), ("steam:99", StoreId::Steam)] {
        assert!(!library.uninstall(id, store).ok);
    }
    assert_eq!(opened.list().len(), 3);
}

#[test]
fn gog_splits_options_without_a_shell() {
    assert_eq!(split_options(" -a  \"b c\" --d=\"e f\" & calc"), ["-a", "b c", "--d=e f", "&", "calc"]);
}

const FULL: &str = "Maker.TestGameTwo_1.2.0.0_x64__0123456789abc";

fn xbox(name: &str, app: &str) -> (TempDir, XboxAdapter) {
    let dir = tempdir().unwrap();
    let config = format!(
        "<?xml version=\"1.0\"?><Game><Identity Name=\"Maker.TestGameTwo\"/><ExecutableList><Executable Name=\"a.exe\" Id=\"Game\"/></ExecutableList>\n<ShellVisuals DefaultDisplayName=\"{name}\" PublisherDisplayName=\"A Seller\"\n SplashScreenImage=\"Splash.png\"/></Game>"
    );
    write(dir.path(), "game/MicrosoftGame.config", config);
    write(dir.path(), "game/AppxManifest.xml", format!("<Package><Applications><Application Id=\"{app}\" Executable=\"a.exe\"></Application></Applications></Package>"));
    write(dir.path(), "game/Splash.png", "");
    write(dir.path(), "other/file.txt", "");
    let pack = |name: &str, folder: &str| key(name, &[("packagerootfolder", text(&dir.path().join(folder)))]);
    let keys = vec![pack(FULL, "game"), pack("Some.Calculator_1.0.0.0_x64__0123456789abc", "other"), pack("Microsoft.GamingApp_1.0.0.0_x64__0123456789abc", "game")];
    (dir, XboxAdapter::new(Box::new(move || Some(keys.clone()))))
}

#[test]
fn xbox_finds_games_among_windows_apps_and_opens_them_by_name() {
    let (dir, adapter) = xbox("Salt &amp; Test", "Game");
    let scan = adapter.scan().unwrap();
    let id = "Maker.TestGameTwo_0123456789abc";
    let cover_file = Some(dir.path().join("game").join("Splash.png"));
    assert_eq!((scan.games, scan.problems), (vec![FoundGame { cover_file, folder: Some(dir.path().join("game")), makers: Makers { developers: vec![], publishers: vec!["A Seller".into()] }, ..FoundGame::new(id, "Salt & Test", GameKind::Game) }], vec![]));
    let program = adapter.program(id).unwrap().unwrap();
    assert!(text(&program.file).ends_with("explorer.exe"));
    assert_eq!(program.options, [format!("shell:AppsFolder\\{id}!Game")]);
}

#[test]
fn xbox_works_out_a_missing_name_and_refuses_an_unsafe_one() {
    assert_eq!(xbox("ms-resource:Name", "Game").1.scan().unwrap().games[0].name, "Test Game Two");
    let scan = xbox("Test", "Game &quot; calc").1.scan().unwrap();
    assert!(scan.games.is_empty() && scan.problems.len() == 1 && scan.problems[0].contains("Test Game Two"));
    assert_eq!((family_name(FULL).as_deref(), family_name("App")), (Some("Maker.TestGameTwo_0123456789abc"), None));
    assert_eq!((attribute("<A B='1'/>", "A", "B").as_deref(), attribute("<A C=\"1\"/>", "A", "B")), (Some("1"), None));
}

struct NothingOwned;

impl OwnedGames for NothingOwned {
    fn owned(&self, _: StoreId) -> Vec<OwnedBy> {
        Vec::new()
    }

    fn is_hidden(&self, _: StoreId) -> bool {
        false
    }
}

#[test]
fn one_game_from_two_stores_is_one_card_and_starts_from_the_store_that_was_picked() {
    let folder = tempdir().unwrap();
    let steam = folder.path().join("steam");
    write(&steam, "steamapps/libraryfolders.vdf", library_list(&[text(&steam)]));
    write(&steam, "steamapps/appmanifest_20.acf", manifest(20, "Test Game", &[]));
    write(&steam, "steamapps/appmanifest_30.acf", manifest(30, "Test Game 2", &[]));
    let epic = epic(&[json!({})], "", Some(item()));
    let gog_folder = folder.path().join("gog");
    write(&gog_folder, "Game.exe", "");
    let gog = gog(vec![key("12", &[("gamename", "Another"), ("path", text(&gog_folder)), ("exe", "Game.exe")])]);
    let (opened, started) = (Opened::default(), Arc::new(Mutex::new(Vec::new())));
    let starts = Arc::clone(&started);
    let adapters: Adapters = Arc::new(vec![Arc::new(SteamAdapter::new(Box::new(move || Some(steam.clone())))), Arc::new(epic.adapter), Arc::new(gog)]);
    let start = Box::new(move |program: &Program| {
        starts.lock().unwrap().push(program.file.clone());
        Ok(())
    });
    let library = Library::new(adapters, Arc::new(NothingOwned), opened.open(), start);

    let games = library.scan().games;
    let short: Vec<_> = games.iter().map(|game| (game.id.as_str(), game.name.as_str(), &game.stores[..], &game.installed_from[..])).collect();
    let (both, only, other) = ([StoreId::Steam, StoreId::Epic], [StoreId::Steam], [StoreId::Gog]);
    assert_eq!(short, [("steam:20", "Test Game", &both[..], &both[..]), ("steam:30", "Test Game 2", &only, &only), ("gog:12", "Another", &other, &other)]);
    // Only Epic says who made it.
    assert_eq!(library.details("steam:20", None).developers, ["A Maker"]);
    // Only Epic has a picture for it.
    assert!(text(&library.art_file(games[0].cover.as_ref().unwrap()).unwrap()).contains(PICTURE));

    assert!(library.play("steam:20", None).ok && library.play("steam:20", Some(StoreId::Epic)).ok);
    assert!(!library.play("steam:20", Some(StoreId::Gog)).ok);
    assert_eq!(opened.list()[0], "steam://rungameid/20");
    assert!(opened.list().len() == 2 && opened.list()[1].starts_with("com.epicgames.launcher://"));
    assert!(library.play("gog:12", None).ok);
    assert_eq!(*started.lock().unwrap(), [gog_folder.join("Game.exe")]);
}

/// A made-up store with one game, or one that always fails.
struct Pretend {
    id: StoreId,
    works: bool,
}

fn download(id: &str, name: &str, status: DownloadStatus, cover: Option<&str>) -> FoundDownload {
    FoundDownload {
        store_id: id.into(),
        name: name.into(),
        status,
        update: false,
        total_bytes: Some(1),
        done_bytes: None,
        estimated: false,
        speed: None,
        cover_file: cover.map(PathBuf::from),
    }
}

impl StoreAdapter for Pretend {
    fn id(&self) -> StoreId {
        self.id
    }

    fn scan(&self) -> Result<StoreScan> {
        if !self.works {
            return Err(Error::Other("no"));
        }
        let game = FoundGame { cover_file: Some("/pictures/cover.jpg".into()), ..FoundGame::new("7", "Test game", GameKind::Game) };
        Ok(StoreScan { found: true, games: vec![game], problems: vec![], ..StoreScan::default() })
    }

    fn launch_address(&self, store_id: &str) -> Option<Result<String>> {
        Some(Ok(format!("steam://rungameid/{store_id}")))
    }

    fn details(&self, _: &str, _: Option<&str>) -> Option<Result<GameDetails>> {
        let one = Achievement {
            id: "a".into(),
            name: "A".into(),
            description: String::new(),
            hidden: false,
            unlocked: true,
            unlocked_at: None,
            progress: None,
            rarity: None,
            picture: Some("a.jpg".into()),
        };
        Some(Ok(GameDetails { about: Some("Made up".into()), achievements: Some(vec![one]), ..GameDetails::default() }))
    }

    fn achievement_picture(&self, store_id: &str, picture: &str) -> Option<PathBuf> {
        Some(format!("/pictures/{store_id}/{picture}").into())
    }

    fn downloads(&self) -> Vec<FoundDownload> {
        vec![download("1", "A", DownloadStatus::Paused, None), download("2", "B", DownloadStatus::Downloading, Some("/pictures/b.jpg"))]
    }

    fn downloads_address(&self) -> Option<&'static str> {
        self.works.then_some("steam://open/downloads")
    }
}

fn pretend(works: bool) -> Adapters {
    Arc::new(vec![Arc::new(Pretend { id: StoreId::Gog, works: false }), Arc::new(Pretend { id: StoreId::Steam, works })])
}

#[test]
fn starts_and_shows_only_what_it_has_found_even_when_one_store_fails() {
    let opened = Opened::default();
    let library = Library::new(pretend(true), Arc::new(NothingOwned), opened.open(), Box::new(|_| Ok(())));
    assert_eq!(library.details("steam:7", None), GameDetails::default());
    let scan = library.get();
    assert_eq!((scan.games.len(), scan.problems), (1, vec!["GOG couldn’t be checked. Try scanning again.".to_owned()]));
    assert_eq!(["steam:7", "steam:8", "https://example.com"].map(|id| library.play(id, None).ok), [true, false, false]);
    assert_eq!(opened.list(), ["steam://rungameid/7"]);

    assert_eq!(library.art_file(scan.games[0].cover.as_ref().unwrap()), Some("/pictures/cover.jpg".into()));
    for bad in ["steam/7/hero", "steam/8/cover", "steam/7/../../secrets", "steam/7", "steam", "", "steam/8/achievement/a.jpg"] {
        assert_eq!(library.art_file(&format!("{ART}{bad}")), None, "{bad}");
    }
    assert_eq!(library.art_file("nonsense"), None);
    let details = library.details("steam:7", None);
    assert_eq!(library.art_file(details.achievements.unwrap()[0].picture.as_ref().unwrap()), Some("/pictures/7/a.jpg".into()));
}

#[test]
fn says_so_when_the_store_doesnt_open() {
    let library = Library::new(pretend(true), Arc::new(NothingOwned), Arc::new(|_| Err(Error::Missing)), Box::new(|_| Ok(())));
    library.scan();
    let result = library.play("steam:7", None);
    assert!(!result.ok && result.message.contains("didn’t start"));
}

#[test]
fn puts_the_active_download_first_and_only_opens_the_stores_own_page() {
    let opened = Opened::default();
    let downloads = Downloads::new(Arc::new(vec![Arc::new(Pretend { id: StoreId::Steam, works: true })]), opened.open());
    let found = downloads.get();
    assert_eq!(found.iter().map(|download| download.id.as_str()).collect::<Vec<_>>(), ["steam:2", "steam:1"]);
    assert_eq!(downloads.art_file(found[0].cover.as_ref().unwrap()), Some("/pictures/b.jpg".into()));
    assert_eq!(downloads.art_file(&format!("{ART}steam/1/cover")), None);
    assert!(downloads.open_page(StoreId::Steam).ok && !downloads.open_page(StoreId::Gog).ok);
    assert_eq!(opened.list(), ["steam://open/downloads"]);
}
