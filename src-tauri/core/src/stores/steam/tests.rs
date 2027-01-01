use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::Arc;
use std::time::SystemTime;

use chrono::{Duration, Local};
use serde_json::json;
use tempfile::{TempDir, tempdir};

use super::app_types::{find_app_type, find_install_size, find_makers, find_tags};
use super::binary::parse_binary;
use super::*;
use crate::makers::Makers;
use crate::shared::DownloadStatus::{self, *};
use crate::shared::{InstallSize, Progress};
use crate::testing::{app_info_file, app_info_name, app_info_with, binary, library_list, local_config, manifest, write, write_app_info};

fn adapter(folder: &Path) -> SteamAdapter {
    let folder = folder.to_owned();
    SteamAdapter::new(Box::new(move || Some(folder.clone())))
}

fn scan(folder: &Path) -> StoreScan {
    adapter(folder).scan().unwrap()
}

fn path(folder: &TempDir) -> &str {
    folder.path().to_str().unwrap()
}

/// A Steam folder that lists only itself.
fn steam() -> TempDir {
    let steam = tempdir().unwrap();
    write(steam.path(), "steamapps/libraryfolders.vdf", library_list(&[path(&steam)]));
    steam
}

fn names(scan: &StoreScan) -> Vec<&str> {
    scan.games.iter().map(|game| game.name.as_str()).collect()
}

mod what_an_app_is {
    use super::*;

    #[test]
    fn finds_the_type_of_each_app() {
        let file = app_info_file(&[(111, "Game"), (222, "Application")]);
        assert_eq!([111, 222, 333].map(|id| find_app_type(&file, id).unwrap()), [Some("game".into()), Some("application".into()), None]);
    }

    #[test]
    fn refuses_a_damaged_file_at_any_length_instead_of_hanging_or_guessing() {
        let file = app_info_file(&[(111, "Game"), (222, "Application")]);
        for length in 0..file.len() - 10 {
            assert!(find_app_type(&file[..length], 222).is_err(), "{length}");
        }
    }

    #[test]
    fn knows_which_file_an_app_is_in() {
        // Public Steam ids, checked against real files.
        assert_eq!([228980, 4628710, 471560, 764].map(file_number), [0x97, 0x00, 0x0c, 0x28]);
    }
}

mod how_big_an_app_is {
    use serde_json::Value;

    use super::*;

    fn part(size: &str, download: &str) -> Value {
        json!({ "manifests": { "public": { "gid": "1", "size": size, "download": download }, "beta": { "gid": "2", "size": "999", "download": "999" } } })
    }

    fn only(limit: Value, more: Value) -> Value {
        let mut part = part("5000", "5000");
        part["config"] = limit;
        part.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        part
    }

    fn file(depots: Value) -> Vec<u8> {
        app_info_with(&[(110, json!({ "appinfo": { "appid": 110 } })), (111, json!({ "appinfo": { "appid": 111, "depots": depots } }))])
    }

    fn size(depots: Value) -> Option<InstallSize> {
        find_install_size(&file(depots), 111).unwrap()
    }

    const fn is(bytes: u64, download_bytes: Option<u64>) -> Option<InstallSize> {
        Some(InstallSize { bytes, download_bytes })
    }

    #[test]
    fn adds_up_the_parts_a_windows_pc_gets_in_english() {
        let depots = json!({
            "112": part("6000000000", "4000000000"),
            "113": only(json!({ "oslist": "windows", "osarch": "64", "language": "english", "lowviolence": "" }), json!({})),
            "114": only(json!({ "oslist": "macos,windows" }), json!({})),
            "115": only(json!({ "oslist": "macos" }), json!({})),
            "116": only(json!({ "oslist": "linux" }), json!({})),
            "117": only(json!({ "osarch": "32" }), json!({})),
            "118": only(json!({ "language": "german" }), json!({})),
            "119": only(json!({ "lowviolence": "1" }), json!({})),
            "120": only(json!({}), json!({ "dlcappid": "900" })),
            "228989": only(json!({}), json!({ "depotfromapp": "228980", "sharedinstall": "1" })),
            // Never released, so nobody gets it.
            "121": { "config": { "oslist": "windows" } },
            "branches": { "public": { "buildid": "1" } },
            "baselanguages": "english",
        });
        assert_eq!(size(depots), is(6_000_010_000, Some(4_000_010_000)));
    }

    #[test]
    fn reads_sizes_kept_as_numbers() {
        assert_eq!(size(json!({ "112": { "manifests": { "public": { "size": 6_000_000_000u64, "download": 7 } } } })), is(6_000_000_000, Some(7)));
    }

    #[test]
    fn says_it_isnt_known_instead_of_giving_a_total_with_something_missing() {
        assert_eq!(size(json!({})), None);
        assert_eq!(size(json!({ "112": part("5", "5"), "113": part("", "5"), "114": part("lots", "5") })), None);
        assert_eq!(size(json!({ "112": part("5", "5"), "113": { "depotfromapp": "50" } })), None);
        assert_eq!(size(json!({ "112": part("5", "4"), "113": { "manifests": { "public": { "size": "5" } } } })), is(10, None));
        assert_eq!([110, 333].map(|id| find_install_size(&file(json!({ "112": part("5", "5") })), id).unwrap()), [None, None]);
    }

    #[test]
    fn refuses_a_damaged_file_at_any_length_instead_of_hanging_or_guessing() {
        let file = file(json!({ "112": part("5", "5") }));
        for length in 0..file.len() {
            assert!(find_install_size(&file[..length], 111).is_err(), "{length}");
        }
    }

    #[test]
    fn is_part_of_a_games_details_when_steam_has_saved_it() {
        let steam = steam();
        let found = || adapter(steam.path()).details("111", None).unwrap().unwrap().install_size;
        assert_eq!(found(), None);
        write(steam.path(), &app_info_name(111), file(json!({ "112": part("5", "4") })));
        assert_eq!(found(), is(5, Some(4)));
        write(steam.path(), &app_info_name(111), "nonsense");
        assert_eq!(found(), None);
    }
}

mod what_kind_of_game_it_is {
    use super::*;

    #[test]
    fn reads_the_tags_steam_has_saved() {
        let about = json!({ "name": "Made up", "store_tags": { "0": 1716, "1": "1663", "2": "x" }, "category": { "category_2": 1, "category_38": 0, "other": 1 } });
        let file = app_info_with(&[(110, json!({ "appinfo": { "appid": 110 } })), (111, json!({ "appinfo": { "common": about } }))]);
        assert_eq!(find_tags(&file, 111).unwrap(), ["singleplayer", "fps", "roguelike"]);
        assert!(find_tags(&file, 110).unwrap().is_empty() && find_tags(&file, 333).unwrap().is_empty());
        assert!(find_tags(&file[..file.len() - 1], 111).is_err());

        let steam = steam();
        let found = || adapter(steam.path()).details("111", None).unwrap().unwrap().tags;
        assert!(found().is_empty());
        write(steam.path(), &app_info_name(111), file);
        assert_eq!(found(), ["singleplayer", "fps", "roguelike"]);
    }

    #[test]
    fn reads_the_tags_of_many_games_at_once() {
        let steam = steam();
        let tagged = |tag: u32| json!({ "appinfo": { "common": { "store_tags": { "0": tag } } } });
        // Two that share a file, one whose file is damaged and one with no file.
        let beside = (112..).find(|id| app_info_name(*id) == app_info_name(111)).unwrap();
        let damaged = (112..).find(|id| app_info_name(*id) != app_info_name(111)).unwrap();
        let missing = (damaged + 1..).find(|id| ![111, damaged].map(app_info_name).contains(&app_info_name(*id))).unwrap();
        write(steam.path(), &app_info_name(111), app_info_with(&[(111, tagged(1716)), (beside, tagged(1663))]));
        write(steam.path(), &app_info_name(damaged), "nonsense");
        let ids = [111, beside, damaged, missing].map(|id| id.to_string());
        let mut asked: Vec<&str> = ids.iter().map(String::as_str).collect();
        asked.push("../111");
        let found = adapter(steam.path()).tags(&asked);
        assert_eq!((found.len(), &found["111"][..], &found[&ids[1]][..]), (2, &["roguelike"][..], &["fps"][..]));
    }

    #[test]
    fn reads_who_made_a_game_even_if_its_page_was_never_opened() {
        let people = json!({ "0": { "type": "developer", "name": "A Maker" }, "1": { "type": "publisher", "name": "A Seller" }, "2": { "type": "franchise", "name": "A Series" }, "3": { "type": "developer", "name": " " }, "4": "x" });
        let file = app_info_with(&[(110, json!({ "appinfo": { "appid": 110 } })), (111, json!({ "appinfo": { "common": { "associations": people } } }))]);
        assert_eq!(find_makers(&file, 110).unwrap(), Makers::default());
        assert!(find_makers(&file[..file.len() - 1], 111).is_err());

        let steam = steam();
        write(steam.path(), &app_info_name(111), file);
        let found = adapter(steam.path()).details("111", None).unwrap().unwrap();
        assert_eq!((found.developers, found.publishers), (vec!["A Maker".to_owned()], vec!["A Seller".to_owned()]));
        // The same for many at once, without any it says nothing about.
        let all = adapter(steam.path()).makers(&["110", "111", "../111"]);
        assert_eq!((all.len(), &all["111"].developers[..]), (1, &["A Maker".to_owned()][..]));
    }
}

mod scanning {
    use super::*;

    #[test]
    fn finds_games_on_every_drive_once_each_with_pictures_size_and_last_played() {
        let (steam, other) = (tempdir().unwrap(), tempdir().unwrap());
        write(steam.path(), "steamapps/libraryfolders.vdf", library_list(&[path(&steam), path(&other)]));
        write(steam.path(), "steamapps/appmanifest_11.acf", manifest(11, "Test game A", &[("LastPlayed", "1700000000"), ("installdir", "Game A")]));
        write(other.path(), "steamapps/appmanifest_22.acf", manifest(22, "Test game B", &[("installdir", "../../elsewhere")]));
        write(other.path(), "steamapps/appmanifest_11.acf", manifest(11, "Test game A", &[]));
        let art = steam.path().join("appcache").join("librarycache").join("11");
        write(&art, "library_hero.jpg", "");
        write(&art, "abc123/header.jpg", "");
        let StoreScan { found, games, problems, .. } = scan(steam.path());
        assert!(found && problems.is_empty());
        let game = |id: &str, name: &str| FoundGame { size_bytes: Some(1048576), ..FoundGame::new(id, name, GameKind::Game) };
        assert_eq!(
            games,
            [
                FoundGame {
                    folder: Some(steam.path().join("steamapps").join("common").join("Game A")),
                    last_played: Some("2023-11-14T22:13:20.000Z".into()),
                    cover_file: Some(art.join("abc123").join("header.jpg")),
                    hero_file: Some(art.join("library_hero.jpg")),
                    ..game("11", "Test game A")
                },
                game("22", "Test game B"),
            ]
        );
    }

    #[test]
    fn separates_apps_and_leaves_out_tools_and_games_still_being_installed() {
        let steam = steam();
        for (id, kind) in [(31, "Application"), (32, "Tool"), (33, "Game")] {
            write(steam.path(), &format!("steamapps/appmanifest_{id}.acf"), manifest(id, &format!("Test {kind}"), &[]));
            write_app_info(steam.path(), id, kind);
        }
        write(steam.path(), "steamapps/appmanifest_34.acf", manifest(34, "Half installed", &[("StateFlags", "1026")]));
        write(steam.path(), "steamapps/appmanifest_35.acf", manifest(35, "Being updated", &[("StateFlags", "1030")]));
        write(steam.path(), "steamapps/appmanifest_36.acf", manifest(36, "Proton 9.0", &[]));
        write(steam.path(), "steamapps/appmanifest_37.acf", manifest(37, "Protonaut", &[]));
        let games: Vec<_> = scan(steam.path()).games.into_iter().map(|game| (game.name, game.kind)).collect();
        let expected = [("Test Application", GameKind::App), ("Test Game", GameKind::Game), ("Being updated", GameKind::Game), ("Protonaut", GameKind::Game)];
        assert_eq!(games, expected.map(|(name, kind)| (name.to_owned(), kind)));
    }

    #[test]
    fn skips_damaged_files_with_a_reason_and_keeps_the_rest() {
        let steam = tempdir().unwrap();
        write(steam.path(), "steamapps/libraryfolders.vdf", "\"libraryfolders\" {");
        write(steam.path(), "steamapps/appmanifest_41.acf", manifest(41, "Good game", &[]));
        write(steam.path(), "steamapps/appmanifest_42.acf", &manifest(42, "Cut short", &[])[..40]);
        write(steam.path(), "steamapps/appmanifest_43.acf", manifest(43, "Bad id", &[("appid", "43 & calc")]));
        write(steam.path(), &app_info_name(41), "nonsense");
        let scan = scan(steam.path());
        assert_eq!(names(&scan), ["Good game"]);
        assert_eq!(scan.problems.len(), 3);
    }

    #[test]
    fn explains_when_a_drive_is_missing() {
        let steam = tempdir().unwrap();
        write(steam.path(), "steamapps/libraryfolders.vdf", library_list(&[path(&steam), &format!("{}-unplugged", path(&steam)), "\\\\server\\games"]));
        let problems = scan(steam.path()).problems;
        assert_eq!(problems.len(), 2);
        assert!(problems[0].contains("isn’t on this PC") && problems[1].contains("connect the drive"));
    }

    #[test]
    fn never_changes_steams_files() {
        let steam = steam();
        write(steam.path(), "steamapps/appmanifest_51.acf", manifest(51, "Test game", &[]));
        scan(steam.path());
        assert_eq!(fs::read_to_string(steam.path().join("steamapps/appmanifest_51.acf")).unwrap(), manifest(51, "Test game", &[]));
    }

    #[test]
    fn says_so_when_steam_isnt_there_and_only_makes_addresses_from_plain_numbers() {
        let steam = SteamAdapter::new(Box::new(|| None));
        assert_eq!(steam.scan().unwrap(), StoreScan::default());
        assert_eq!(steam.launch_address("51"), Some(Ok("steam://rungameid/51".into())));
        for bad in ["", "0", "51/x", "51 -x", "../51"] {
            assert!(steam.launch_address(bad).unwrap().is_err() && steam.install_address(bad).unwrap().is_err());
        }
    }
}

mod achievements {
    use super::*;

    fn icon(letter: &str) -> String {
        format!("{}.jpg", letter.repeat(40))
    }

    fn list() -> Vec<u8> {
        let entry = |name: &str| {
            json!({
                "name": name,
                "display": { "name": { "english": format!("{name} title"), "german": "Titel" }, "desc": { "english": format!("{name} words") }, "hidden": 0, "icon": icon("a"), "icon_gray": icon("b") },
            })
        };
        let counts = |mut entry: serde_json::Value, stat: &str, max: u32| {
            entry["progress"] = json!({ "min_val": 0, "max_val": max, "value": { "operation": "statvalue", "operand1": stat } });
            entry
        };
        let mut second = entry("second");
        second["display"]["hidden"] = json!("1");
        let mut speed = entry("speed");
        speed["display"]["name"] = json!("Plain text");
        speed["display"]["desc"] = json!("");
        let mut last = entry("last");
        last["display"]["icon"] = json!("../../secret");
        binary(&json!({ "11": { "version": 3, "stats": {
            "1": { "type": "ACHIEVEMENTS", "bits": {
                "0": entry("first"), "1": second, "2": counts(entry("fish"), "fishSold", 500), "3": counts(speed, "topSpeed", 150), "4": counts(entry("once"), "fishSold", 1), "31": last,
            } },
            "2": { "type": "INT", "name": "fishSold" },
            "3": { "type": "FLOAT", "name": "topSpeed" },
        } } }))
    }

    fn done() -> Vec<u8> {
        binary(&json!({ "cache": {
            "crc": 1,
            "1": { "data": 1 | (1i32 << 31), "achievementtimes": { "0": 1700000000 } },
            "2": { "data": 460 },
            "3": { "data": 132.7f32.to_bits() },
        } }))
    }

    const LIST: &str = "appcache/stats/UserGameStatsSchema_11.bin";

    #[test]
    fn reads_groups_text_and_numbers() {
        let root = parse_binary(&binary(&json!({ "A": { "b": "words", "c": -5, "d": 0.5 } }))).unwrap();
        let group = root.group("a").unwrap();
        assert_eq!(["b", "c", "d"].map(|name| group.text(name).unwrap()), ["words", "-5", "0.5"]);
    }

    #[test]
    fn refuses_a_damaged_file_at_any_length_instead_of_hanging_or_guessing() {
        let list = list();
        for length in 0..list.len() {
            assert!(parse_binary(&list[..length]).is_err(), "{length}");
        }
        assert!(parse_binary(&[5, 65, 0, 8]).is_err());
        assert!(parse_binary(&b"\0a\0".repeat(50)).is_err());
    }

    #[test]
    fn puts_together_the_list_whats_unlocked_progress_and_rarity() {
        let steam = steam();
        let page = json!([
            ["descriptions", { "data": { "strSnippet": "Sun &amp; sand" } }],
            ["associations", { "data": { "rgDevelopers": [{ "strName": "Someone" }, { "strName": null }], "rgPublishers": [{ "strName": "A Seller" }] } }],
            ["achievementmap", { "data": json!([[11, [["first", { "flAchieved": 80.5 }], ["fish", { "flAchieved": 900 }]]]]).to_string() }],
            ["achievements", { "data": { "vecUnachieved": [{ "strID": "second", "flAchieved": 3.2 }] } }],
        ]);
        write(steam.path(), "userdata/5/config/localconfig.vdf", local_config(&[]));
        write(steam.path(), "userdata/5/config/librarycache/11.json", page.to_string());
        write(steam.path(), LIST, list());
        write(steam.path(), "appcache/stats/UserGameStats_5_11.bin", done());
        let adapter = adapter(steam.path());
        let details = adapter.details("11", None).unwrap().unwrap();
        assert_eq!((details.about.as_deref(), details.developers, details.publishers, details.problem), (Some("Sun & sand"), vec!["Someone".to_owned()], vec!["A Seller".to_owned()], None));
        let achievements = details.achievements.unwrap();
        let [first, second, fish, speed, once, last] = ["first", "second", "fish", "speed", "once", "last"].map(|id| achievements.iter().find(|one| one.id == id).unwrap());
        assert_eq!(achievements.len(), 6);
        assert_eq!((first.id.as_str(), first.name.as_str(), first.description.as_str()), ("first", "first title", "first words"));
        assert_eq!((first.hidden, first.unlocked, first.unlocked_at.as_deref()), (false, true, Some("2023-11-14T22:13:20.000Z")));
        assert_eq!((first.progress, first.rarity, first.picture.clone()), (None, Some(80.5), Some(icon("a"))));
        assert_eq!((second.unlocked, second.hidden, second.rarity, second.picture.clone()), (false, true, Some(3.2), Some(icon("b"))));
        assert_eq!((fish.progress, fish.rarity), (Some(Progress { done: 460.0, total: 500.0 }), None));
        assert_eq!(speed.name, "Plain text");
        assert!((speed.progress.unwrap().done - 132.7).abs() < 0.01);
        assert_eq!(once.progress, None);
        assert_eq!((last.unlocked, &last.unlocked_at, &last.picture), (true, &None, &None));

        let saved = steam.path().join("appcache").join("achievementscache").join("11").join(sha1_hex(&icon("a")));
        assert_eq!(adapter.achievement_picture("11", &icon("a")), Some(saved));
        assert_eq!(adapter.achievement_picture("11", "../secret"), None);
        assert_eq!(adapter.achievement_picture("../11", &icon("a")), None);
    }

    /// Hogwarts Legacy's are all secret, and v1.0 said that under 0.1% of players had them.
    #[test]
    fn ignores_the_0_steam_saves_for_secret_ones_that_are_unlocked() {
        let steam = steam();
        let page = json!([
            ["achievementmap", { "data": json!([[11, [["first", { "flAchieved": 83.7 }]]]]).to_string() }],
            ["achievements", { "data": {
                "vecHighlight": [{ "strID": "second", "flAchieved": 12.0 }, { "strID": "speed", "flAchieved": 0 }],
                "vecAchievedHidden": [{ "strID": "first", "flAchieved": 0 }, { "strID": "second", "flAchieved": 0 }, { "strID": "last", "flAchieved": 0 }, { "strID": "fish", "flAchieved": 5.5 }],
            } }],
        ]);
        write(steam.path(), "userdata/5/config/localconfig.vdf", local_config(&[]));
        write(steam.path(), "userdata/5/config/librarycache/11.json", page.to_string());
        write(steam.path(), LIST, list());
        let achievements = adapter(steam.path()).details("11", None).unwrap().unwrap().achievements.unwrap();
        let rarity = |id: &str| achievements.iter().find(|one| one.id == id).unwrap().rarity;
        // "speed" really is that rare, and nothing says how rare "last" is.
        assert_eq!(["first", "second", "last", "fish", "speed"].map(rarity), [Some(83.7), Some(12.0), None, Some(5.5), Some(0.0)]);
    }

    #[test]
    fn shows_everything_as_locked_before_the_first_time_playing() {
        let steam = steam();
        write(steam.path(), LIST, list());
        assert!(adapter(steam.path()).details("11", None).unwrap().unwrap().achievements.unwrap().iter().all(|one| !one.unlocked));
    }

    #[test]
    fn finds_every_accounts_record_and_what_it_says_is_unlocked() {
        let steam = steam();
        write(steam.path(), LIST, list());
        for name in ["UserGameStats_5_11.bin", "UserGameStats_6_11.bin", "UserGameStats_x_11.bin", "UserGameStats_5.bin", "other.bin"] {
            write(steam.path(), &format!("appcache/stats/{name}"), done());
        }
        let adapter = adapter(steam.path());
        let mut records = adapter.achievement_records();
        records.sort_by(|a, b| a.file.cmp(&b.file));
        let names: Vec<_> = records.iter().map(|record| (record.file.file_name().unwrap().to_str().unwrap(), record.store_id.as_str())).collect();
        assert_eq!(names, [("UserGameStats_5_11.bin", "11"), ("UserGameStats_6_11.bin", "11")]);
        assert!((crate::time::now() - records[0].changed).abs() < 60_000);
        let unlocked: Vec<_> = adapter.unlocked(&records[0]).unwrap().into_iter().map(|one| one.id).collect();
        assert_eq!(unlocked, ["first", "last"]);
    }

    #[test]
    fn tells_apart_none_not_saved_and_damaged() {
        let with = |file: Option<Vec<u8>>| {
            let steam = steam();
            if let Some(file) = file {
                write(steam.path(), LIST, file);
            }
            let details = adapter(steam.path()).details("11", None).unwrap().unwrap();
            (details.achievements.map(|all| all.len()), details.problem.is_some())
        };
        assert_eq!(with(Some(binary(&json!({ "11": { "version": 1 } })))), (Some(0), false));
        assert_eq!(with(None), (None, false));
        assert_eq!(with(Some(list()[..40].to_vec())), (None, true));
    }
}

mod playtime {
    use super::*;

    #[test]
    fn reads_totals_and_ignores_a_two_week_time_left_over_from_before() {
        let steam = steam();
        let config = local_config(&[
            ("11", &[("LastPlayed", "1700000000"), ("Playtime", "458"), ("Playtime2wks", "61")]),
            ("22", &[("LastPlayed", "1600000000"), ("Playtime", "90"), ("Playtime2wks", "61")]),
            ("33", &[("cloud", "x")]),
            ("44", &[("LastPlayed", "99999999999999"), ("Playtime", "-3")]),
        ]);
        write(steam.path(), "userdata/5/config/localconfig.vdf", config);
        let times: HashMap<String, SteamPlaytime> = read_playtimes(steam.path(), "5", 1_700_100_000_000).unwrap();
        let is = |minutes, minutes_two_weeks, last_played| SteamPlaytime { minutes, minutes_two_weeks, last_played };
        assert_eq!(times["11"], is(Some(458), Some(61), 1700000000));
        assert_eq!(times["22"], is(Some(90), Some(0), 1600000000));
        assert_eq!((times["33"], times["44"]), (is(None, None, 0), is(None, None, 0)));
    }

    #[test]
    fn adds_them_to_a_scan_for_whoever_used_steam_last() {
        let steam = steam();
        write(steam.path(), "steamapps/appmanifest_11.acf", manifest(11, "Test game", &[("LastPlayed", "1700000000")]));
        write(steam.path(), "userdata/5/config/localconfig.vdf", local_config(&[("11", &[("LastPlayed", "1600000000"), ("Playtime", "458")])]));
        write(steam.path(), "userdata/6/config/localconfig.vdf", local_config(&[("11", &[("Playtime", "1")])]));
        File::options().write(true).open(steam.path().join("userdata/6/config/localconfig.vdf")).unwrap().set_modified(SystemTime::UNIX_EPOCH).unwrap();
        let game = &scan(steam.path()).games[0];
        // The game's own record is newer here, so that date wins.
        assert_eq!((game.minutes_played, game.last_played.as_deref()), (Some(458), Some("2023-11-14T22:13:20.000Z")));
    }

    #[test]
    fn still_finds_the_games_when_the_times_are_damaged() {
        let steam = steam();
        write(steam.path(), "steamapps/appmanifest_11.acf", manifest(11, "Test game", &[]));
        write(steam.path(), "userdata/5/config/localconfig.vdf", "\"broken");
        let scan = scan(steam.path());
        assert_eq!((names(&scan), scan.games[0].minutes_played), (vec!["Test game"], None));
        assert!(scan.problems.len() == 1 && scan.problems[0].contains("playtime"));
    }
}

mod downloading {
    use super::*;

    const GB: u64 = 1 << 30;
    const LOG: &str = "logs/content_log.txt";
    const RUNNING: &str = "AppID 61 state changed : Update Required,Update Queued,Update Running,Update Started,";
    const DOWNLOADING: &str = "AppID 61 App update changed : Running Update,Downloading,Staging,";
    const GOING: [&str; 3] = [RUNNING, DOWNLOADING, "Downloading 100 chunks for depot 62 (962)"];

    /// Lines as Steam writes them, in the PC's own time.
    fn lines(said: &[&str], seconds_ago: i64) -> String {
        let at = (Local::now() - Duration::seconds(seconds_ago)).format("%Y-%m-%d %H:%M:%S");
        said.iter().map(|said| format!("[{at}] {said}\r\n")).collect()
    }

    fn record(flags: u32, over: &[(&str, &str)]) -> String {
        let (flags, total) = (flags.to_string(), (2 * GB).to_string());
        let values = [&[("StateFlags", flags.as_str()), ("BytesToDownload", &total), ("BytesDownloaded", "0")], over].concat();
        let staged: String = [(62, 3 * GB), (63, GB)].iter().map(|(id, size)| format!("\"{id}\"\n{{\n\"manifest\"\t\t\"9{id}\"\n\"size\"\t\t\"{size}\"\n}}\n")).collect();
        manifest(61, "Test download", &values).replace("\t\"UserConfig\"\n\t{\n", &format!("\t\"StagedDepots\"\n\t{{\n{staged}"))
    }

    struct Steam(TempDir, SteamAdapter);

    impl Steam {
        fn with(manifest: &str, log: &str) -> Self {
            let folder = steam();
            write(folder.path(), "steamapps/appmanifest_61.acf", manifest);
            if !log.is_empty() {
                write(folder.path(), LOG, log);
            }
            let adapter = adapter(folder.path());
            Self(folder, adapter)
        }

        fn going() -> Self {
            Self::with(&record(1026, &[]), &lines(&GOING, 0))
        }

        fn pieces(&self, part: u32, count: usize, mark: &[u8; 4]) {
            write(self.0.path(), &format!("steamapps/downloading/state_61_{part}.patch"), [mark.as_slice(), &vec![0; 20 + 24 * count]].concat());
        }

        fn says(&self, more: &str) {
            OpenOptions::new().append(true).open(self.0.path().join(LOG)).unwrap().write_all(more.as_bytes()).unwrap();
        }

        fn status(&self) -> Option<DownloadStatus> {
            self.1.downloads().first().map(|download| download.status)
        }
    }

    #[test]
    fn works_out_progress_from_finished_pieces_and_follows_it_as_it_moves() {
        let steam = Steam::going();
        steam.pieces(62, 50, b"MO42");
        steam.pieces(63, 0, b"MO42");
        let expected = FoundDownload {
            store_id: "61".into(),
            name: "Test download".into(),
            status: Downloading,
            update: false,
            total_bytes: Some(2 * GB),
            done_bytes: Some(3 * GB / 4),
            estimated: true,
            speed: None,
            cover_file: None,
        };
        assert_eq!(steam.1.downloads(), [expected]);

        steam.pieces(62, 100, b"MO42");
        // The last line isn't finished yet, so it waits for the rest.
        steam.says(&(lines(&["Downloading 10 chunks for depot 63 (963)", "Current download rate: 221.582 Mbps"], 0) + "[2026-"));
        steam.pieces(63, 5, b"MO42");
        let download = &steam.1.downloads()[0];
        assert_eq!((download.done_bytes, download.speed.as_ref().unwrap().mbps), (Some(7 * GB / 4), 221.582));
    }

    /// As Steam wrote it in December 2026, with a made-up size. Nothing about pieces can be read here.
    fn started(at: &str) -> String {
        lines(&[RUNNING, DOWNLOADING, &format!("AppID 61 update started : download 0/{}, store 0/0, {at}/{} ", 2 * GB, 4 * GB)], 0)
    }

    type Count = Arc<Mutex<Option<Written>>>;

    fn counting(folder: &Path, count: &Count, db: &Database) -> SteamAdapter {
        let (place, counting) = (folder.to_owned(), Arc::clone(count));
        SteamAdapter::counting(
            Box::new(move || Some(place.clone())),
            Box::new(move |file| {
                assert!(file.ends_with("steam.exe"));
                *counting.lock().unwrap()
            }),
            db.clone(),
        )
    }

    fn counted(log: &str) -> (Steam, Count) {
        let Steam(folder, _) = Steam::with(&record(1026, &[]), log);
        let count = Arc::new(Mutex::new(Some(Written { process: 7, started: 1, bytes: 500 })));
        let adapter = counting(folder.path(), &count, &Database::unavailable());
        (Steam(folder, adapter), count)
    }

    fn done(steam: &Steam) -> Option<u64> {
        let download = &steam.1.downloads()[0];
        assert_eq!(download.estimated, download.done_bytes.is_some());
        download.done_bytes
    }

    #[test]
    fn works_out_progress_from_how_much_steam_has_written() {
        let (steam, count) = counted(&lines(&[RUNNING], 0));
        let write = |bytes| *count.lock().unwrap() = Some(Written { process: 7, started: 1, bytes: 500 + bytes });
        assert_eq!(done(&steam), None);
        steam.says(&started("reuse 0/0, delta 0/0, stage 0"));
        write(GB);
        assert_eq!(done(&steam), Some(GB / 2));
        write(3 * GB);
        assert_eq!(done(&steam), Some(3 * GB / 2));
        write(9 * GB);
        assert_eq!(done(&steam), Some(2 * GB));
        // Steam was restarted, so the count began again.
        *count.lock().unwrap() = Some(Written { process: 8, started: 2, bytes: 10 * GB });
        assert_eq!(done(&steam), None);
    }

    #[test]
    fn still_knows_how_much_is_done_after_aether_closes_and_opens_again() {
        let db = Database::in_memory().unwrap();
        let (mut steam, count) = counted(&lines(&[RUNNING], 0));
        let write = |process, started, bytes| *count.lock().unwrap() = Some(Written { process, started, bytes: 500 + bytes });
        let reopen = |steam: &mut Steam| steam.1 = counting(steam.0.path(), &count, &db);
        reopen(&mut steam);
        assert_eq!(done(&steam), None);
        steam.says(&started("reuse 0/0, delta 0/0, stage 0"));
        write(7, 1, GB);
        assert_eq!(done(&steam), Some(GB / 2));

        // Steam carries on while Aether is closed.
        write(7, 1, 3 * GB);
        reopen(&mut steam);
        assert_eq!(done(&steam), Some(3 * GB / 2));
        // Twice, because the second time nothing new was seen to start.
        reopen(&mut steam);
        assert_eq!(done(&steam), Some(3 * GB / 2));

        // Steam was restarted, and Windows gave it the same number.
        write(7, 2, 3 * GB);
        reopen(&mut steam);
        assert_eq!(done(&steam), None);

        // A different download of the same game, which also copies from files that are already there.
        write(7, 1, 3 * GB);
        steam.says(&started("reuse 0/900, delta 0/0, stage 0"));
        assert_eq!(done(&steam), None);
        reopen(&mut steam);
        assert_eq!(done(&steam), None);
    }

    #[test]
    fn doesnt_guess_from_writes_when_it_missed_the_start_or_steam_is_copying_old_files() {
        let (steam, _) = counted(&started("reuse 0/900, delta 0/0, stage 0"));
        assert_eq!(done(&steam), None);
        let old = lines(&["AppID 61 update started : download 0/9, store 0/0, reuse 0/0, delta 0/0, stage 0/9 "], 60);
        let (steam, _) = counted(&(old + &lines(&GOING, 0)));
        assert_eq!(done(&steam), None);
    }

    #[test]
    fn shows_the_first_speed_steam_mentions() {
        let steam = Steam::going();
        steam.says(&lines(&["Increasing target number of download connections to 9 (rate was 0.000, now 102.391)"], 0));
        assert_eq!(steam.1.downloads()[0].speed.as_ref().unwrap().mbps, 102.391);
    }

    #[test]
    fn says_the_amount_isnt_known_instead_of_guessing() {
        let steam = Steam::going();
        let known = || {
            let download = &steam.1.downloads()[0];
            (download.status, download.total_bytes, download.done_bytes, download.estimated)
        };
        let unknown = (Downloading, Some(2 * GB), None, false);
        assert_eq!(known(), unknown);
        steam.pieces(62, 50, b"NEW!");
        assert_eq!(known(), unknown);
        // More pieces than Steam said there are.
        steam.pieces(62, 101, b"MO42");
        assert_eq!(known(), unknown);
    }

    #[test]
    fn uses_steams_own_number_once_it_is_paused() {
        let log = lines(&[RUNNING], 60) + &lines(&["AppID 61 state changed : Update Required,Update Paused,Update Started, (Paused)"], 50);
        let steam = Steam::with(&record(1538, &[("BytesDownloaded", &GB.to_string())]), &log);
        steam.pieces(62, 5, b"MO42");
        let download = &steam.1.downloads()[0];
        assert_eq!((download.status, download.done_bytes, download.estimated, &download.speed), (Paused, Some(GB), false, &None));
    }

    #[test]
    fn doesnt_call_it_downloading_when_steam_has_gone_quiet_or_show_an_old_speed() {
        let steam = Steam::with(&record(1026, &[]), &lines(&[&GOING[..], &["Current download rate: 50.000 Mbps"]].concat(), 600));
        let download = &steam.1.downloads()[0];
        assert_eq!((download.status, &download.speed), (Stopped, &None));
    }

    #[test]
    fn tells_waiting_getting_ready_and_installing_apart() {
        let steam = Steam::with(&record(1026, &[]), &lines(&["AppID 61 state changed : Update Required,Update Queued,"], 0));
        let next = |said: &[&str]| {
            steam.says(&lines(said, 0));
            steam.status()
        };
        assert_eq!(steam.status(), Some(Waiting));
        assert_eq!(next(&[RUNNING, "AppID 61 App update changed : Running Update,Preallocating,"]), Some(Preparing));
        // Workshop items use the game's id too, but aren't the game.
        assert_eq!(next(&[DOWNLOADING, "AppID 61 Workshop update changed : None"]), Some(Downloading));
        assert_eq!(next(&["AppID 61 App update changed : Running Update,Committing,"]), Some(Installing));
        assert_eq!(next(&["AppID 61 state changed : Fully Installed,"]), None);
    }

    #[test]
    fn works_from_the_record_alone_when_there_is_no_log() {
        let found = |flags| Steam::with(&record(flags, &[]), "").1.downloads().first().map(|download| (download.status, download.update));
        assert_eq!(found(1538), Some((Paused, false)));
        // Installed, and installed with an update that hasn't started.
        assert_eq!((found(4), found(6)), (None, None));
        assert_eq!(found(1542), Some((Paused, true)));
    }

    #[test]
    fn leaves_out_steams_tools() {
        assert_eq!(Steam::with(&record(1026, &[("name", "Steamworks Common Redistributables")]), &lines(&GOING, 0)).status(), None);
    }

    #[test]
    fn keeps_the_last_look_while_steam_is_writing_its_file() {
        let steam = Steam::going();
        let before = steam.1.downloads();
        assert_eq!(before.len(), 1);
        write(steam.0.path(), "steamapps/appmanifest_61.acf", &record(1026, &[])[..60]);
        assert_eq!(steam.1.downloads(), before);
    }

    #[test]
    fn starts_again_when_steam_starts_a_new_log() {
        let steam = Steam::going();
        assert_eq!(steam.status(), Some(Downloading));
        write(steam.0.path(), LOG, lines(&["AppID 61 state changed : Fully Installed,"], 0));
        assert_eq!(steam.status(), None);
    }

    /// Everything Steam writes about one game from start to finish.
    fn whole(app: u32, state: &str, bytes: u64) -> Vec<String> {
        vec![
            format!("AppID {app} state changed : {state}Update Queued,Update Running,"),
            format!("AppID {app} update started : download 0/{bytes}, store 0/0, reuse 0/0, delta 0/0, stage 0/{} ", bytes * 2),
            format!("AppID {app} starting commit from \"c:\\steam\\steamapps\\downloading\\{app}\" to \"c:\\steam\\steamapps\\common\\Folder {app}\" : 4 updated, 0 moved, 0 deleted files"),
            format!("AppID {app} state changed : Fully Installed,Update Queued,Update Running,"),
            format!("AppID {app} finished update, 1 mounted depots (BuildID 5) : 62 (962),"),
            format!("AppID {app} scheduler finished : removed from schedule (result No Error, state 0xc) "),
        ]
    }

    fn said(lines_said: &[String], seconds_ago: i64) -> String {
        lines(&lines_said.iter().map(String::as_str).collect::<Vec<_>>(), seconds_ago)
    }

    #[test]
    fn lists_what_finished_even_before_aether_opened() {
        let log = said(&whole(61, "Update Required,", GB), 7200) + &said(&whole(61, "Update Required,Fully Installed,", 300), 60) + &said(&whole(77, "Update Required,", 500), 30);
        let steam = Steam::with(&record(4, &[]), &log);
        let found = |hours: i64| -> Vec<_> {
            let since = (Local::now() - Duration::hours(hours)).timestamp_millis();
            steam.1.finished_downloads(since).into_iter().map(|one| (one.name, one.update, one.total_bytes.unwrap())).collect()
        };
        // The last has been uninstalled since, so only its folder still has a name.
        let latest = [("Test download".to_owned(), true, 300), ("Folder 77".to_owned(), false, 500)];
        assert_eq!(found(1), latest);
        assert_eq!(found(3), [&[("Test download".to_owned(), false, GB)], &latest[..]].concat());
        // It follows the log from there.
        steam.says(&said(&whole(61, "Update Required,Fully Installed,", 9), 0));
        assert_eq!(found(1).len(), 3);
    }

    #[test]
    fn only_counts_a_download_of_the_game_that_really_finished() {
        let whole = whole(61, "Update Required,", GB);
        let ended = &whole[5];
        let nothing_new = ["AppID 61 finished update, 1 mounted depots (BuildID 5) : ".to_owned()];
        // Paused or cancelled, then something from the Workshop, which never says "finished update".
        let log = [&whole[..2], std::slice::from_ref(ended), &nothing_new, &whole[1..2], std::slice::from_ref(ended), &nothing_new].concat();
        let steam = Steam::with(&record(4, &[]), &said(&log, 0));
        assert_eq!(steam.1.finished_downloads(0), []);
        // Carried on after the pause.
        steam.says(&said(&whole, 0));
        assert_eq!(steam.1.finished_downloads(0).len(), 1);
    }

    #[test]
    fn leaves_steams_tools_out_of_what_finished() {
        let steam = Steam::with(&record(4, &[("name", "Steamworks Common Redistributables")]), &said(&whole(61, "Update Required,", GB), 0));
        assert_eq!(steam.1.finished_downloads(0), []);
    }

    #[test]
    fn knows_of_an_update_that_steam_has_left_until_later() {
        let waiting = |flags: u32, said: &[&str]| Steam::with(&record(flags, &[]), &lines(said, 60)).1.waiting_updates();
        // From Steam's record of the game alone.
        assert_eq!(waiting(4, &[]), [""; 0]);
        assert_eq!(waiting(6, &[]), ["61"]);
        assert_eq!(waiting(2, &[]), [""; 0], "it isn't installed yet");
        // The log is written first, so it wins.
        let found = "AppID 61 state changed : Update Required,Fully Installed,";
        assert_eq!(waiting(4, &[found]), ["61"]);
        assert_eq!(waiting(6, &[found, "AppID 61 state changed : Fully Installed,"]), [""; 0]);
        assert_eq!(waiting(6, &["AppID 61 state changed : Update Required,Fully Installed,Files Missing,Uninstalling,"]), [""; 0]);
        // It isn't a download until it starts.
        let steam = Steam::with(&record(6, &[]), &lines(&[found], 60));
        assert_eq!((steam.1.downloads(), steam.1.waiting_updates()), (vec![], vec!["61".to_owned()]));
        steam.says(&lines(&["AppID 61 state changed : Fully Installed,"], 0));
        assert_eq!(steam.1.waiting_updates(), [""; 0]);
    }

    #[test]
    fn leaves_out_updates_to_steams_own_tools() {
        let steam = Steam::with(&record(6, &[("name", "Steamworks Common Redistributables")]), "");
        assert_eq!(steam.1.waiting_updates(), [""; 0]);
    }
}
