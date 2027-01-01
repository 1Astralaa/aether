mod common;

use std::sync::{Arc, Mutex};

use aether_core::Result;
use aether_core::database::Database;
use aether_core::net::{ActivityLog, Answer, NetworkGate};
use aether_core::news::games::{GamesNews, KEEP_FOR, MOST_EACH, MOST_GAMES, PAUSE, TOO_OLD};
use aether_core::shared::{GameKind, GameNews, LibraryGame, PostKind, StoreId};
use aether_core::shop::pictures::Pictures;
use common::{Internet, LOST, Opened, PICTURE, TestClock, bytes, json, status, too_often};
use serde_json::{Value, json as value};
use tempfile::TempDir;
use url::Url;

// Made-up posts in the layout Steam uses. None of these games are real.

const PICTURE_NAME: &str = "0123456789abcdef0123456789abcdef01234567.png";
const HOUR: i64 = 3_600;
/// 2026-12-24T12:00:00Z, in seconds as Steam writes it.
const NOW: i64 = 1_798_113_600;

fn post(id: &str, title: &str, hours_ago: i64, over: Value) -> Value {
    let mut post = value!({
        "gid": id, "event_name": title, "event_type": 28, "published": 1, "hidden": 0, "unlisted": 0,
        "rtime32_end_time": NOW - hours_ago * HOUR + HOUR,
        "jsondata": value!({ "localized_summary": [null], "localized_capsule_image": [PICTURE_NAME] }).to_string(),
        "announcement_body": { "clanid": "77", "posttime": NOW - hours_ago * HOUR, "tags": ["mod_reviewed"], "body": "[p]Some words.[/p]" },
    });
    for (path, new) in over.as_object().unwrap() {
        *post.pointer_mut(path).unwrap() = new.clone();
    }
    post
}

fn posts(all: Value) -> Result<Answer> {
    json(value!({ "success": 1, "events": all }))
}

fn game(id: &str, name: &str, installed: bool, last_played: Option<&str>) -> LibraryGame {
    LibraryGame {
        id: id.into(),
        name: name.into(),
        kind: GameKind::Game,
        cover: None,
        hero: None,
        stores: vec![StoreId::Steam],
        installed,
        installed_from: Vec::new(),
        owners: Vec::new(),
        played_by: Vec::new(),
        size_bytes: None,
        minutes_played: None,
        minutes_timed: 0,
        timed_stores: vec![],
        minutes_two_weeks: None,
        minutes_this_week: None,
        last_session: None, joined: false, uninstall_from: vec![], added: None, own: None,
        last_played: last_played.map(str::to_owned),
    }
}

struct Setup {
    _folder: TempDir,
    db: Database,
    internet: Internet,
    activity: Arc<ActivityLog>,
    gate: Arc<NetworkGate>,
    opened: Opened,
    clock: TestClock,
    library: Arc<Mutex<Vec<LibraryGame>>>,
    news: GamesNews,
}

fn set_up(library: Vec<LibraryGame>, reply: impl FnMut(&Url) -> Result<Answer> + Send + 'static) -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let db = Database::in_memory().unwrap();
    let internet = Internet::new(reply);
    let (activity, gate) = internet.gate(&db);
    let (opened, clock) = (Opened::default(), TestClock::at("2026-12-24T12:00:00Z"));
    let pictures = Pictures::new("game-news", folder.path().join("pictures"), Arc::clone(&gate));
    let library = Arc::new(Mutex::new(library));
    let games = Arc::clone(&library);
    let on_steam = |name: &str| (name == "Also On Steam").then(|| "30".to_owned());
    let news = GamesNews::new(db.clone(), Arc::clone(&gate), pictures, Box::new(move || games.lock().unwrap().clone()), Box::new(on_steam), opened.open(), clock.clock());
    Setup { _folder: folder, db, internet, activity, gate, opened, clock, library, news }
}

fn one() -> Vec<LibraryGame> {
    vec![game("steam:10", "One", true, None)]
}

fn two() -> Vec<LibraryGame> {
    vec![game("steam:10", "One", true, None), game("steam:20", "Two", true, None)]
}

fn titles(news: &GameNews) -> Vec<&str> {
    news.posts.iter().map(|post| post.title.as_str()).collect()
}

fn app(url: &Url) -> String {
    url.query_pairs().find(|(key, _)| key == "appid").map(|(_, id)| id.into_owned()).unwrap_or_default()
}

#[test]
fn makes_no_request_while_offline() {
    let setup = set_up(one(), |_| posts(value!([])));
    setup.gate.set_online(false);
    let news = setup.news.load(true);
    assert_eq!((setup.internet.count(), news.checked_at, news.failed), (0, None, false));
}

#[test]
fn reads_updates_videos_streams_and_other_news() {
    let all = value!([
        post("1", "Patch 2", 1, value!({ "/event_type": 13 })),
        post("2", "Notes", 2, value!({ "/announcement_body/tags": ["patchnotes"] })),
        post("3", "Trailer", 3, value!({ "/announcement_body/body": "[p]Watch.[/p][previewyoutube=\"abc;full\"][/previewyoutube]" })),
    ]);
    let news = set_up(one(), move |_| posts(all.clone())).news.load(false);
    let read: Vec<_> = news.posts.iter().map(|post| (post.title.as_str(), post.kind, post.video, post.game_id.as_str())).collect();
    assert_eq!(read, [("Patch 2", PostKind::Update, false, "steam:10"), ("Notes", PostKind::Update, false, "steam:10"), ("Trailer", PostKind::News, true, "steam:10")]);
    assert_eq!(news.posts[2].summary.as_deref(), Some("Watch."));
    assert_eq!(news.posts[0].at, "2026-12-24T11:00:00.000Z");
}

#[test]
fn leaves_out_posts_that_steam_hides_or_that_make_no_sense() {
    let all = value!([
        post("1", "Hidden", 1, value!({ "/hidden": 1 })),
        post("2", "Draft", 1, value!({ "/published": 0 })),
        post("3", "Vote for us", 1, value!({ "/announcement_body/tags": ["mod_hide_library_overview"] })),
        post("../4", "Bad id", 1, value!({})),
        post("5", "", 1, value!({})),
        post("6", "From the future", -2, value!({})),
        post("7", "Old", TOO_OLD / 3_600_000 + 1, value!({})),
        post("8", "Over", 5, value!({ "/event_type": 11 })),
        null, 4, {},
        post("9", "Still on", 0, value!({ "/event_type": 11 })),
    ]);
    let news = set_up(one(), move |_| posts(all.clone())).news.load(false);
    assert_eq!(titles(&news), ["Still on"]);
    assert_eq!(news.posts[0].kind, PostKind::Stream);
}

#[test]
fn writes_the_start_of_a_post_as_plain_text() {
    let body = format!("[h2]Hello[/h2][img]{{STEAM_CLAN_IMAGE}}/77/a.png[/img][img src=\"x\"][/img][list][*]One \\[beta][/list]{}", "word ".repeat(100));
    let news = set_up(one(), move |_| posts(value!([post("1", "Long", 1, value!({ "/announcement_body/body": body }))]))).news.load(false);
    let summary = news.posts[0].summary.clone().unwrap();
    assert!(summary.starts_with("Hello • One [beta] word") || summary.starts_with("Hello • One [beta]word"), "{summary}");
    assert!(summary.ends_with("word…") && summary.chars().count() <= 201, "{summary}");
}

#[test]
fn asks_about_installed_games_first_then_the_ones_played_last() {
    let mut library: Vec<_> = (100..140).map(|id| game(&format!("steam:{id}"), &format!("Game {id}"), false, None)).collect();
    library.push(game("steam:1", "Played", false, Some("2026-12-01T00:00:00.000Z")));
    library.push(game("steam:2", "Installed", true, None));
    library.push(LibraryGame { kind: GameKind::App, ..game("steam:3", "An app", true, None) });
    let setup = set_up(library, |_| posts(value!([])));
    setup.news.load(false);
    let asked: Vec<String> = setup.internet.sent.lock().unwrap().iter().map(|(url, _)| app(url)).collect();
    assert_eq!(asked.len(), MOST_GAMES);
    assert!(asked.contains(&"1".into()) && asked.contains(&"2".into()) && !asked.contains(&"3".into()));
}

#[test]
fn covers_other_stores_games_only_if_steam_is_known_to_sell_them() {
    let library = vec![game("epic:abc", "Also On Steam", true, None), game("epic:def", "Only On Epic", true, None)];
    let setup = set_up(library, |_| posts(value!([post("1", "News", 1, value!({}))])));
    let news = setup.news.load(false);
    assert_eq!((setup.internet.count(), news.posts[0].game_id.as_str()), (1, "epic:abc"));
}

#[test]
fn one_busy_game_doesnt_fill_the_row() {
    let setup = set_up(two(), |url| {
        let busy = app(url) == "10";
        posts((0..8).map(|n| post(&format!("{}{n}", app(url)), &format!("{} {n}", app(url)), if busy { n } else { 100 + n }, value!({}))).collect())
    });
    let news = setup.news.load(false);
    assert_eq!(titles(&news), ["10 0", "10 1", "10 2", "20 0", "20 1", "20 2"]);
    assert_eq!(news.posts.len(), 2 * MOST_EACH);
}

#[test]
fn asks_again_only_after_a_few_hours_unless_told_to() {
    let setup = set_up(two(), |_| posts(value!([])));
    setup.news.load(false);
    setup.clock.forward(KEEP_FOR - 1);
    setup.news.load(false);
    assert_eq!(setup.internet.count(), 2);
    setup.news.load(true);
    assert_eq!(setup.internet.count(), 4);
    setup.clock.forward(KEEP_FOR);
    setup.news.load(false);
    assert_eq!(setup.internet.count(), 6);
}

#[test]
fn only_asks_about_a_new_game_once_it_is_in_the_library_and_forgets_removed_ones() {
    let setup = set_up(one(), |url| posts(value!([post(&app(url), &app(url), 1, value!({}))])));
    setup.news.load(false);
    *setup.library.lock().unwrap() = vec![game("steam:20", "Two", true, None)];
    assert_eq!(titles(&setup.news.load(false)), ["20"]);
    assert_eq!(setup.internet.count(), 2);
    let left: i64 = setup.db.with(|db| db.query_row("SELECT count(*) FROM game_news", [], |row| row.get(0))).unwrap();
    assert_eq!(left, 1);
}

#[test]
fn leaves_steam_alone_for_a_while_when_it_refuses_and_keeps_what_it_had() {
    let library = (10..30).map(|id| game(&format!("steam:{id}"), &format!("Game {id}"), true, None)).collect();
    let setup = set_up(library, |url| posts(value!([post(&app(url), "Saved", 1, value!({}))])));
    setup.news.load(false);
    setup.internet.forget();
    let until = aether_core::time::parse("2026-12-24T13:00:00Z");
    setup.internet.reply(move |_| too_often(until));
    let news = setup.news.load(true);
    // At most the few that were already on their way.
    assert!(news.failed && !news.posts.is_empty() && setup.internet.count() <= 4);
    let before = setup.internet.count();
    setup.clock.forward(PAUSE + 1);
    setup.news.load(true);
    assert_eq!(setup.internet.count(), before);
    setup.clock.set("2026-12-24T13:00:01Z");
    setup.internet.reply(|_| posts(value!([])));
    assert!(!setup.news.load(true).failed);
}

#[test]
fn a_game_without_a_news_page_or_with_an_odd_answer_doesnt_stop_the_others() {
    let setup = set_up(two(), |url| if app(url) == "10" { status(400) } else { posts(value!([post("1", "News", 1, value!({}))])) });
    let news = setup.news.load(false);
    assert_eq!((titles(&news), news.failed), (vec!["News"], false));
    setup.internet.reply(|_| json(value!({ "changed": true })));
    assert!(setup.news.load(true).failed);
}

#[test]
fn going_offline_partway_isnt_steams_fault() {
    let setup = set_up(one(), |_| Err(LOST));
    let gate = Arc::clone(&setup.gate);
    setup.internet.reply(move |_| {
        gate.set_online(false);
        Err(LOST)
    });
    assert!(!setup.news.load(true).failed);
}

#[test]
fn only_shows_pictures_from_steam() {
    let bad = value!({ "localized_capsule_image": ["../../x.png"], "localized_title_image": [null] }).to_string();
    let setup = set_up(one(), move |url| if app(url).is_empty() { bytes(PICTURE) } else { posts(value!([post("1", "Good", 1, value!({})), post("2", "Bad", 2, value!({ "/jsondata": bad }))])) });
    let news = setup.news.load(false);
    assert_eq!(news.posts[1].picture, None);
    let picture = news.posts[0].picture.clone().unwrap();
    assert!(setup.news.pictures().file(&picture).unwrap().exists());
    assert_eq!(setup.internet.asked()[1], format!("https://clan.fastly.steamstatic.com/images/77/{PICTURE_NAME}"));
}

#[test]
fn only_opens_posts_steam_listed_and_lists_each_connection() {
    let setup = set_up(one(), |_| posts(value!([post("123", "News", 1, value!({}))])));
    setup.news.load(false);
    assert!(setup.news.open("123").ok && !setup.news.open("124").ok && !setup.news.open("https://elsewhere.example/").ok);
    assert_eq!(setup.opened.list(), ["https://store.steampowered.com/news/app/10/view/123"]);
    let entry = &setup.activity.list()[0];
    assert_eq!((entry.reason.as_str(), entry.address.as_str()), ("Checked news about your games", "store.steampowered.com"));
}

const BODY: &str = "[p]Hello [url=\"https://example.com/a\"]there[/url][/p][img]{STEAM_CLAN_IMAGE}/77/89abcdef0123456789abcdef0123456789abcdef.png[/img][previewyoutube=\"abcdefghijk;full\"][/previewyoutube]";

#[test]
fn reads_a_whole_post_here_without_asking_again() {
    let setup = set_up(one(), |url| if app(url).is_empty() { bytes(PICTURE) } else { posts(value!([post("1", "News", 1, value!({ "/announcement_body/body": BODY }))])) });
    setup.news.load(false);
    let page = value!(setup.news.read("1").unwrap());
    assert_eq!(setup.internet.count(), 1);
    assert_eq!(page["parts"][0]["inside"][1]["site"], "example.com");
    assert_eq!(page["parts"][2], value!({ "kind": "video", "link": 1 }));
    // The address of the picture is Aether's own, and it's only downloaded once it's shown.
    let picture = page["parts"][1]["src"].as_str().unwrap();
    assert!(setup.news.pictures().file(picture).unwrap().exists());
    assert_eq!(setup.news.read("2"), None);
}

#[test]
fn only_opens_links_that_are_in_the_post() {
    let setup = set_up(one(), |_| posts(value!([post("1", "News", 1, value!({ "/announcement_body/body": BODY }))])));
    setup.news.load(false);
    assert!(setup.news.open_link("1", 0).ok && setup.news.open_link("1", 1).ok);
    assert!(!setup.news.open_link("1", 2).ok && !setup.news.open_link("2", 0).ok);
    assert_eq!(setup.opened.list(), ["https://example.com/a", "https://www.youtube.com/watch?v=abcdefghijk"]);
}

#[test]
fn removes_a_post_and_its_pictures_once_it_isnt_in_the_news() {
    let setup = set_up(one(), |url| if app(url).is_empty() { bytes(PICTURE) } else { posts((0..6).map(|n| post(&n.to_string(), "News", n, value!({ "/announcement_body/body": BODY }))).collect()) });
    setup.news.load(false);
    assert!(setup.news.read("2").is_some() && setup.news.read("3").is_none());
    let picture = value!(setup.news.read("0").unwrap())["parts"][1]["src"].as_str().unwrap().to_owned();
    let file = setup.news.pictures().file(&picture).unwrap();
    setup.news.load(true);
    assert!(file.exists());
    setup.internet.reply(|_| posts(value!([post("9", "Newer", 0, value!({}))])));
    setup.news.load(true);
    assert!(setup.news.read("0").is_none() && setup.news.read("9").is_some() && !file.exists());
}

#[test]
fn asks_again_about_posts_an_older_aether_saved_without_their_words() {
    let setup = set_up(one(), |_| posts(value!([post("1", "News", 1, value!({}))])));
    setup.news.load(false);
    setup.db.with(|db| db.execute("UPDATE game_news SET value = json_remove(value, '$[0].body')", [])).unwrap();
    assert!(setup.news.read("1").unwrap().parts.is_empty());
    setup.news.load(false);
    assert_eq!((setup.internet.count(), setup.news.read("1").unwrap().parts.len()), (2, 1));
}
