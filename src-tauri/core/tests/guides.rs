mod common;

use std::sync::Arc;

use aether_core::Result;
use aether_core::accounts::Accounts;
use aether_core::database::Database;
use aether_core::guides::{Guides, KEEP_FOR};
use aether_core::net::{ActivityLog, Answer, NetworkGate};
use aether_core::shared::{Community, StoreId};
use aether_core::shop::pictures::Pictures;
use aether_core::stores::steam::SteamAdapter;
use aether_core::testing::{login_users, write};
use aether_core::vault::Vault;
use common::{Internet, LOST, Opened, PICTURE, TestClock, bytes, json, status};
use serde_json::{Value, json as value, to_value};
use tempfile::TempDir;
use url::Url;

// Made up, in the layout Steam's documents describe. No real key, account, game or guide is used here.
const KEY: &str = "0123456789ABCDEF0123456789ABCDEF";
const STEAM_ID: &str = "76561197960265738";
const MAP: &str = "https://images.steamusercontent.com/ugc/1/map/";

struct Plain;

impl Vault for Plain {
    fn encrypt(&self, words: &str) -> Result<Vec<u8>> {
        Ok(words.into())
    }

    fn decrypt(&self, bytes: &[u8]) -> Result<String> {
        Ok(String::from_utf8_lossy(bytes).into_owned())
    }
}

struct Setup {
    _folder: TempDir,
    internet: Internet,
    activity: Arc<ActivityLog>,
    gate: Arc<NetworkGate>,
    opened: Opened,
    clock: TestClock,
    accounts: Arc<Accounts>,
    guides: Guides,
}

fn guide(id: &str, title: &str, over: Value) -> Value {
    let mut guide = value!({
        "result": 1, "publishedfileid": id, "creator": "76561197960265799", "title": title, "short_description": "All of\n[b]the map[/b]",
        "preview_url": MAP, "visibility": 0, "banned": false, "time_updated": 1_798_113_600, "vote_data": { "votes_up": 47, "votes_down": 3 },
    });
    guide.as_object_mut().unwrap().extend(over.as_object().unwrap().clone());
    guide
}

fn reply(url: &Url) -> Result<Answer> {
    match url.path() {
        "/IPlayerService/GetOwnedGames/v1/" => json(value!({ "response": { "game_count": 0 } })),
        "/IPublishedFileService/QueryFiles/v1/" => json(value!({ "response": { "total": 1, "publishedfiledetails": [guide("5", "Every harbour", value!({}))] } })),
        "/ISteamUser/GetPlayerSummaries/v2/" => json(value!({ "response": { "players": [{ "steamid": "76561197960265799", "personaname": "Wren" }] } })),
        "/IPublishedFileService/GetSubSectionData/v1/" => json(value!({ "response": { "sub_sections": [
            { "sectionid": "2", "title": "South", "description_text": "[url=https://b.example/]b[/url]", "sort_order": 2 },
            { "sectionid": "1", "title": "North", "description_text": "[url=https://a.example/]a[/url]\n[previewimg=12;sizeFull,inline;map.png][/previewimg]", "sort_order": 1 },
        ] } })),
        "/IPublishedFileService/GetDetails/v1/" => json(value!({ "response": { "publishedfiledetails": [{ "previews": [{ "previewid": "12", "url": MAP }] }] } })),
        "/ugc/1/map/" => bytes(PICTURE),
        other => panic!("asked for {other}"),
    }
}

fn set_up(connect: bool) -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let steam = folder.path().join("steam");
    write(&steam, "config/loginusers.vdf", login_users(&[(STEAM_ID, "Someone", "1")]));
    let db = Database::in_memory().unwrap();
    let internet = Internet::new(reply);
    let (activity, gate) = internet.gate(&db);
    let (opened, clock) = (Opened::default(), TestClock::at("2027-01-01T12:00:00Z"));
    let accounts = Arc::new(Accounts::new(db, Arc::clone(&gate), Arc::new(vec![Arc::new(SteamAdapter::new(Box::new(move || Some(steam.clone()))))]), Box::new(Plain), clock.clock()));
    if connect {
        let result = accounts.connect(StoreId::Steam, KEY, Some(STEAM_ID));
        assert!(result.ok, "{}", result.message);
    }
    internet.forget();
    let copies = |game: &str| if game == "epic:x" { vec!["epic:x".to_owned(), "steam:10".to_owned()] } else { vec![game.to_owned()].into_iter().filter(|id| id == "gog:1").collect() };
    let pictures = Pictures::new("guide", folder.path().join("pictures"), Arc::clone(&gate));
    let guides = Guides::new(Arc::clone(&gate), Arc::clone(&accounts), Box::new(copies), pictures, opened.open(), clock.clock());
    Setup { _folder: folder, internet, activity, gate, opened, clock, accounts, guides }
}

#[test]
fn lists_guides_with_who_wrote_them() {
    let setup = set_up(true);
    let list = setup.guides.list("epic:x", "");
    let one = &list.guides[0];
    assert_eq!((one.title.as_str(), one.summary.as_deref(), one.author.as_deref(), one.liked), ("Every harbour", Some("All of the map"), Some("Wren"), Some(94)));
    assert!(setup.guides.pictures().file(one.picture.as_deref().unwrap()).is_some());
    let asked = setup.internet.asked();
    assert!(asked[0].contains(r#""appid":10"#) && asked[0].contains(r#""filetype":10"#) && asked[0].contains(r#""query_type":0"#), "{}", asked[0]);
    assert_eq!(asked.len(), 3);
}

#[test]
fn keeps_the_key_out_of_addresses_and_away_from_other_sites() {
    let setup = set_up(true);
    let picture = setup.guides.list("epic:x", "").guides[0].picture.clone().unwrap();
    setup.guides.read("5");
    setup.guides.pictures().file(&picture);
    for (url, headers) in setup.internet.sent.lock().unwrap().iter() {
        assert!(!url.as_str().contains(KEY));
        assert_eq!(headers.iter().any(|(_, value)| value == KEY), url.host_str() == Some("api.steampowered.com"));
    }
    assert!(!format!("{:?}", setup.activity.list()).contains(KEY));
}

#[test]
fn asks_again_only_after_a_while_and_for_other_words() {
    let setup = set_up(true);
    setup.guides.list("epic:x", "");
    let once = setup.internet.count();
    setup.guides.list("epic:x", " ");
    assert_eq!(setup.internet.count(), once);
    setup.guides.list("epic:x", "north  sea");
    assert!(setup.internet.asked()[once].contains(r#""search_text":"north sea""#));
    setup.clock.forward(KEEP_FOR);
    setup.guides.list("epic:x", "");
    assert_eq!(setup.internet.count(), once * 3);
}

#[test]
fn looks_in_other_languages_if_there_are_none_in_english() {
    let setup = set_up(true);
    setup.internet.reply(|url| if url.as_str().contains("English") { json(value!({ "response": { "total": 0 } })) } else { reply(url) });
    assert_eq!(setup.guides.list("epic:x", "").guides.len(), 1);
}

#[test]
fn leaves_out_guides_that_arent_for_everyone() {
    let setup = set_up(true);
    setup.internet.reply(|url| {
        if url.path().contains("QueryFiles") {
            let odd = [value!({ "banned": true }), value!({ "visibility": 2 }), value!({ "maybe_inappropriate_sex": true }), value!({ "content_descriptorids": [3] }), value!({ "publishedfileid": "../5" }), value!({ "title": " " }), value!({ "result": 9 })];
            let mut all: Vec<Value> = odd.into_iter().map(|over| guide("7", "Odd", over)).collect();
            all.push(guide("8", "New", value!({ "preview_url": "https://example.com/x.png", "vote_data": { "votes_up": 2 } })));
            return json(value!({ "response": { "publishedfiledetails": all } }));
        }
        reply(url)
    });
    let list = setup.guides.list("epic:x", "");
    assert_eq!(list.guides.len(), 1);
    assert_eq!((list.guides[0].id.as_str(), list.guides[0].liked, &list.guides[0].picture), ("8", None, &None));
}

#[test]
fn reads_a_guide_in_order_and_opens_its_links() {
    let setup = set_up(true);
    setup.guides.list("epic:x", "");
    let page = setup.guides.read("5");
    assert_eq!((page.problem, page.left_out), (None, false));
    assert_eq!(page.sections.iter().map(|section| section.title.as_deref().unwrap()).collect::<Vec<_>>(), ["North", "South"]);
    let parts = to_value(&page.sections).unwrap();
    assert_eq!((&parts[0]["parts"][0]["link"], &parts[1]["parts"][0]["link"]), (&value!(0), &value!(1)));
    assert!(setup.guides.pictures().file(parts[0]["parts"][1]["src"].as_str().unwrap()).is_some());
    assert!(setup.guides.open_link("5", 1).ok && setup.guides.open("5").ok);
    assert!(!setup.guides.open_link("5", 2).ok && !setup.guides.open("6").ok);
    assert_eq!(setup.opened.list(), ["https://b.example/", "https://steamcommunity.com/sharedfiles/filedetails/?id=5"]);
    // Only one that Steam listed.
    let asked = setup.internet.count();
    assert!(setup.guides.read("6").problem.is_some());
    assert_eq!(setup.internet.count(), asked);
}

#[test]
fn still_shows_the_words_without_names_or_pictures() {
    let setup = set_up(true);
    setup.internet.reply(|url| if url.path().contains("GetDetails") || url.path().contains("Summaries") { status(500) } else { reply(url) });
    assert_eq!(setup.guides.list("epic:x", "").guides[0].author, None);
    let page = setup.guides.read("5");
    assert_eq!((page.sections.len(), page.left_out, page.problem), (2, true, None));
}

#[test]
fn says_what_went_wrong_and_never_says_the_key() {
    let setup = set_up(true);
    for (answer, words) in [(403, "didn’t accept your key"), (429, "slow down"), (500, "couldn’t be reached")] {
        setup.internet.reply(move |_| status(answer));
        let problem = setup.guides.list("epic:x", "").problem.unwrap();
        assert!(problem.contains(words) && !problem.contains(KEY), "{problem}");
    }
    setup.internet.reply(|_| Err(LOST));
    assert!(setup.guides.list("epic:x", "").problem.is_some());
    setup.internet.reply(|_| json(value!([])));
    assert!(setup.guides.list("epic:x", "").problem.is_some());
    assert!(setup.guides.list("gog:1", "").problem.unwrap().contains("on Steam"));
}

#[test]
fn makes_no_request_while_offline_or_without_an_account() {
    let setup = set_up(true);
    setup.gate.set_online(false);
    assert!(setup.guides.list("epic:x", "").problem.unwrap().contains("Offline"));
    setup.gate.set_online(true);
    setup.accounts.disconnect(StoreId::Steam, None);
    assert!(setup.guides.list("epic:x", "").connect);
    assert_eq!(setup.internet.count(), 0);
}

#[test]
fn opens_the_community_in_the_browser() {
    let setup = set_up(false);
    assert!(setup.guides.open_community("epic:x", Community::Discussions).ok);
    assert!(!setup.guides.open_community("gog:1", Community::Guides).ok);
    assert_eq!(setup.opened.list(), ["https://steamcommunity.com/app/10/discussions/"]);
}
