//! Made-up files in each store's layout. None of this comes from a real PC.

use std::fs;
use std::path::Path;

use serde_json::{Value, json};

pub fn write(folder: &Path, name: &str, contents: impl AsRef<[u8]>) {
    let file = folder.join(name);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, contents).unwrap();
}

fn escape(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

pub fn library_list(folders: &[&str]) -> String {
    let entries: String =
        folders.iter().enumerate().map(|(i, folder)| format!("\"{i}\"\n{{\n\"path\"\t\t\"{}\"\n\"apps\"\n{{\n\"10\"\t\t\"1\"\n}}\n}}\n", escape(folder))).collect();
    format!("\"libraryfolders\"\n{{\n{entries}}}\n")
}

/// A Steam record of a game, with some of its values changed.
pub fn manifest(app_id: u32, name: &str, over: &[(&str, &str)]) -> String {
    let id = app_id.to_string();
    let mut values = vec![("appid", id.as_str()), ("name", name), ("StateFlags", "4"), ("LastPlayed", "0"), ("SizeOnDisk", "1048576")];
    for change in over {
        values.retain(|(key, _)| key != &change.0);
        values.push(*change);
    }
    let lines: String = values.iter().map(|(key, value)| format!("\t\"{key}\"\t\t\"{}\"\n", escape(value))).collect();
    format!("\"AppState\"\n{{\n{lines}\t\"UserConfig\"\n\t{{\n\t}}\n}}\n")
}

/// Steam's list of who has signed in on this PC: each one's id, and the names they show and sign in with.
pub fn login_users(people: &[(&str, &str, &str)]) -> String {
    let people: String = people.iter().map(|(id, name, sign_in)| format!("\"{id}\"\n{{\n\"AccountName\" \"{}\"\n\"PersonaName\" \"{}\"\n}}\n", escape(sign_in), escape(name))).collect();
    format!("\"users\"\n{{\n{people}}}\n")
}

/// Steam's settings for one person, with the values for each app id.
pub fn local_config(apps: &[(&str, &[(&str, &str)])]) -> String {
    let apps: String = apps
        .iter()
        .map(|(id, values)| {
            let values: String = values.iter().map(|(key, value)| format!("\"{key}\" \"{value}\" ")).collect();
            format!("\"{id}\" {{ {values}}}\n")
        })
        .collect();
    format!("\"UserLocalConfigStore\"\n{{\n\"Software\" {{ \"Valve\" {{ \"Steam\" {{ \"apps\" {{\n{apps}}} }} }} }}\n}}\n")
}

/// A file in the layout described in app_types.rs, saying only what each app is.
pub fn app_info_file(apps: &[(u32, &str)]) -> Vec<u8> {
    let about = |(id, kind): &(u32, &str)| (*id, json!({ "appinfo": { "appid": id, "common": { "name": "Made up", "type": kind } } }));
    app_info_with(&apps.iter().map(about).collect::<Vec<_>>())
}

/// The same, with any values.
pub fn app_info_with(apps: &[(u32, Value)]) -> Vec<u8> {
    fn values(group: &Value, names: &mut Vec<String>) -> Vec<u8> {
        let mut file = Vec::new();
        for (name, value) in group.as_object().unwrap() {
            let place = names.iter().position(|known| known == name).unwrap_or_else(|| {
                names.push(name.clone());
                names.len() - 1
            });
            let (kind, bytes) = match value {
                Value::Object(_) => (0, values(value, names)),
                Value::String(text) => (1, [text.as_bytes(), &[0]].concat()),
                number => match i32::try_from(number.as_u64().unwrap()) {
                    Ok(number) => (2, number.to_le_bytes().to_vec()),
                    Err(_) => (7, number.as_u64().unwrap().to_le_bytes().to_vec()),
                },
            };
            file.push(kind);
            file.extend((place as u32).to_le_bytes());
            file.extend(bytes);
        }
        file.push(8);
        file
    }
    let numbers = |values: &[u32]| -> Vec<u8> { values.iter().flat_map(|value| value.to_le_bytes()).collect() };
    let mut names = Vec::new();
    let (mut records, mut data) = (Vec::new(), Vec::new());
    for (id, about) in apps {
        let about = [vec![0; 20], values(about, &mut names)].concat();
        records.extend([numbers(&[*id, data.len() as u32, about.len() as u32, 64]), vec![0; 64]].concat());
        data.extend(about);
    }
    let list: Vec<u8> = names.iter().flat_map(|name| [name.as_bytes(), &[0]].concat()).collect();
    let count = apps.len() as u32;
    let header = [numbers(&[0x0756_442a, 1, 0, 256, count, count * 80, names.len() as u32, list.len() as u32, data.len() as u32]), vec![0; 8]].concat();
    [header, records, list, data].concat()
}

/// Writes that file under the name Steam would use.
pub fn write_app_info(steam: &Path, app_id: u32, kind: &str) {
    write(steam, &app_info_name(app_id), app_info_file(&[(app_id, kind)]));
}

pub fn app_info_name(app_id: u32) -> String {
    format!("appcache/appinfo/appinfo_{:02x}.vdf", crate::stores::steam::file_number(app_id))
}

/// A value in the layout described in stores/steam/binary.rs. Decimals become FLOAT, and everything else is what it looks like.
pub fn binary(value: &Value) -> Vec<u8> {
    use serde_json::Value::*;
    let mut file = Vec::new();
    for (name, value) in value.as_object().unwrap() {
        let (kind, bytes) = match value {
            Object(_) => (0, binary(value)),
            String(text) => (1, [text.as_bytes(), &[0]].concat()),
            Number(number) if number.is_f64() => (3, (number.as_f64().unwrap() as f32).to_le_bytes().to_vec()),
            number => (2, (number.as_i64().unwrap() as i32).to_le_bytes().to_vec()),
        };
        file.push(kind);
        file.extend_from_slice(name.as_bytes());
        file.push(0);
        file.extend(bytes);
    }
    file.push(8);
    file
}

pub const PEOPLE: [&str; 2] = ["10", "11"];

/// A Steam with many made-up games, all installed and played, each with a picture and 40 achievements.
/// The programs of the first are at `steamapps/common/Game 1/game.exe`, and so on.
pub fn big_steam(steam: &Path, games: u32) {
    let ids: Vec<u32> = (1..=games).map(|number| number * 10).collect();
    write(steam, "steamapps/libraryfolders.vdf", library_list(&[steam.to_str().unwrap()]));
    let mut records: std::collections::HashMap<String, Vec<(u32, Value)>> = std::collections::HashMap::new();
    for id in &ids {
        let number = id / 10;
        let (name, folder) = (format!("Made-up game {number}"), format!("Game {number}"));
        let played = (1_797_000_000 - i64::from(number) * 3_600).to_string();
        write(steam, &format!("steamapps/appmanifest_{id}.acf"), manifest(*id, &name, &[("installdir", &folder), ("LastPlayed", &played)]));
        write(steam, &format!("steamapps/common/{folder}/game.exe"), "");
        write(steam, &format!("appcache/librarycache/{id}/header.jpg"), [0xff, 0xd8, 0xff, 0xe0]);
        let about = json!({ "appinfo": { "appid": id, "common": { "name": name, "type": "Game", "store_tags": { "0": 19, "1": 492 } } } });
        records.entry(app_info_name(*id)).or_default().push((*id, about));
        let bit = |bit: u32| {
            let words = json!({ "english": format!("Achievement {bit}") });
            (bit.to_string(), json!({ "name": format!("one_{bit}"), "display": { "name": words, "desc": words, "hidden": "0" } }))
        };
        let bits = |count: u32| (0..count).map(bit).collect::<serde_json::Map<_, _>>();
        write(steam, &format!("appcache/stats/UserGameStatsSchema_{id}.bin"), binary(&json!({ id.to_string(): { "stats": { "1": { "type": "4", "bits": bits(32) }, "2": { "type": "4", "bits": bits(8) } } } })));
        for person in PEOPLE {
            let times: serde_json::Map<_, _> = (0..16).map(|bit| (bit.to_string(), json!(1_790_000_000 + bit))).collect();
            write(steam, &format!("appcache/stats/UserGameStats_{person}_{id}.bin"), binary(&json!({ "cache": { "1": { "data": 0xffff, "achievementtimes": times } } })));
        }
    }
    for (name, apps) in records {
        write(steam, &name, app_info_with(&apps));
    }
    let ids: Vec<String> = ids.iter().map(u32::to_string).collect();
    let times: [(&str, &str); 2] = [("Playtime", "700"), ("LastPlayed", "1796000000")];
    let apps: Vec<(&str, &[(&str, &str)])> = ids.iter().map(|id| (id.as_str(), &times[..])).collect();
    for person in PEOPLE {
        write(steam, &format!("userdata/{person}/config/localconfig.vdf"), local_config(&apps));
    }
}
