use std::collections::HashMap;
use std::path::Path;

use serde_json::Value;

use crate::json::{at, list, text};
use crate::makers::Makers;
use crate::stores::files::read_bytes;

/// What Steam saved the last time it showed this game's page. Any part of it can be missing.
#[derive(Debug, Default, PartialEq)]
pub struct SteamPage {
    pub about: Option<String>,
    pub makers: Makers,
    /// The share of players who have each achievement, from 0 to 100. Steam only saves some of them.
    pub rarity: HashMap<String, f64>,
}

const MAX_FILE_SIZE: u64 = 4 * 1024 * 1024;

/// The file is a list of pairs: the name of a section, then what's in it.
pub fn read_page(json: &[u8]) -> SteamPage {
    let page: Value = serde_json::from_slice(json).unwrap_or(Value::Null);
    let section = |name: &str| list(&page, "").iter().rfind(|pair| at(pair, "/0") == name).map_or(&Value::Null, |pair| at(pair, "/1/data"));

    let mut rarity = HashMap::new();
    let mut add = |id: &Value, achievement: &Value| {
        if let (Some(id), Some(share)) = (id.as_str(), at(achievement, "/flAchieved").as_f64().filter(|share| (0.0..=100.0).contains(share))) {
            rarity.insert(id.to_owned(), share);
        }
    };
    let map: Value = section("achievementmap").as_str().and_then(|map| serde_json::from_str(map).ok()).unwrap_or(Value::Null);
    for pair in list(&map, "").iter().flat_map(|app| list(app, "/1")) {
        add(at(pair, "/0"), at(pair, "/1"));
    }
    for name in ["/vecHighlight", "/vecUnachieved", "/vecAchievedHidden"] {
        for achievement in list(section("achievements"), name) {
            // Steam puts 0 for every secret one that is unlocked, whatever the real share is. The other lists have that.
            if name == "/vecAchievedHidden" && at(achievement, "/flAchieved").as_f64() == Some(0.0) {
                continue;
            }
            add(at(achievement, "/strID"), achievement);
        }
    }

    let people = |list_name: &str| list(section("associations"), list_name).iter().filter_map(|one| text(one, "/strName")).collect();
    SteamPage {
        about: text(section("descriptions"), "/strSnippet").map(|about| {
            // The ampersand is last, so "&amp;lt;" becomes "&lt;" and not "<".
            about.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "’").replace("&nbsp;", " ").replace("&amp;", "&")
        }),
        makers: Makers { developers: people("/rgDevelopers"), publishers: people("/rgPublishers") },
        rarity,
    }
}

pub fn read_saved_page(steam_folder: &Path, account: Option<&str>, app_id: &str) -> SteamPage {
    let Some(account) = account else { return SteamPage::default() };
    let file = steam_folder.join("userdata").join(account).join("config").join("librarycache").join(format!("{app_id}.json"));
    read_bytes(&file, MAX_FILE_SIZE).map(|json| read_page(&json)).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copes_with_a_saved_page_of_any_shape() {
        for odd in ["", "[]", "{}", "null", r#"[1,["achievements"],["descriptions",{"data":5}],["achievementmap",{"data":"{"}]]"#] {
            assert_eq!(read_page(odd.as_bytes()), SteamPage::default());
        }
    }
}
