//! Guides that players have written about a game on Steam. Anyone can write one, so nothing in them is trusted.

use std::collections::HashMap;

use serde_json::{Value, json};

use super::post_body::{PICTURES_FROM, PostBody};
use super::shop::address;
use crate::json::{at, list, text, whole};
use crate::shared::GuideSection;
use crate::shop::feed::{address_under, moment, plain};
use crate::{Error, Result, time};

pub const HOW_MANY: usize = 24;
const LONGEST_TITLE: usize = 200;
const LONGEST_SUMMARY: usize = 300;
/// Fewer votes than this say little about a guide.
const ENOUGH_VOTES: u64 = 10;
/// More than any real guide.
const MOST_SECTIONS: usize = 200;
/// Steam's numbers for nudity and adults only. Its own site leaves these out too, unless someone asks for them.
const ADULT: [u64; 3] = [1, 3, 4];

/// One guide in the list.
#[derive(Debug, Clone, PartialEq)]
pub struct Guide {
    /// Steam's id for it, which is only digits.
    pub id: String,
    pub title: String,
    pub summary: Option<String>,
    /// Steam's id for whoever wrote it.
    pub author: Option<String>,
    pub picture: Option<String>,
    /// How many out of 100 voted for it, if enough people have.
    pub liked: Option<u8>,
    pub updated: Option<String>,
}

fn is_id(id: &str) -> bool {
    (1..=20).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_digit())
}

/// Steam's official list, which needs the owner's key: https://partner.steamgames.com/doc/webapi/IPublishedFileService
/// The best come first, or the closest match if there are `words` to look for.
pub fn list_address(app_id: u32, words: &str, english: bool) -> String {
    let mut ask = json!({
        "query_type": if words.is_empty() { 0 } else { 12 },
        "page": 1,
        "numperpage": HOW_MANY,
        "appid": app_id,
        // Guides of every kind.
        "filetype": 10,
        "return_vote_data": true,
        "return_short_description": true,
    });
    if !words.is_empty() {
        ask["search_text"] = words.into();
    }
    if english {
        ask["requiredtags"] = json!(["English"]);
    }
    address("IPublishedFileService/QueryFiles", &ask)
}

pub fn names_address(authors: &[&str]) -> String {
    format!("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?steamids={}", authors.join(","))
}

/// For the pictures in a guide, which its words only mention by number.
pub fn pictures_address(guide: &str) -> String {
    address("IPublishedFileService/GetDetails", &json!({ "publishedfileids": [guide], "includeadditionalpreviews": true }))
}

pub fn sections_address(guide: &str) -> String {
    address("IPublishedFileService/GetSubSectionData", &json!({ "publishedfileid": guide }))
}

/// The guide's own page.
pub fn page(guide: &str) -> String {
    format!("https://steamcommunity.com/sharedfiles/filedetails/?id={guide}")
}

/// A page of the game's community, such as "guides".
pub fn community(app_id: u32, part: &str) -> String {
    format!("https://steamcommunity.com/app/{app_id}/{part}/")
}

pub fn read_list(answer: &Value) -> Result<Vec<Guide>> {
    // Steam leaves out the list when nothing fits, but still says so.
    if at(answer, "/response").as_object().is_none() {
        return Err(Error::Other("Nothing Aether could read."));
    }
    Ok(list(answer, "/response/publishedfiledetails").iter().filter_map(guide).collect())
}

fn guide(entry: &Value) -> Option<Guide> {
    let id = text(entry, "/publishedfileid").filter(|id| is_id(id))?;
    let adult = at(entry, "/maybe_inappropriate_sex") == &Value::Bool(true) || list(entry, "/content_descriptorids").iter().filter_map(whole).any(|one| ADULT.contains(&one));
    // 0 is for everyone to see.
    if whole(at(entry, "/result")).is_some_and(|result| result != 1) || whole(at(entry, "/visibility")).is_some_and(|who| who != 0) || at(entry, "/banned") == &Value::Bool(true) || adult {
        return None;
    }
    let one_line = |path: &str, longest: usize| {
        let words = plain(text(entry, path).as_deref())?;
        let words: String = words.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(longest).collect();
        (!words.is_empty()).then_some(words)
    };
    let votes = |path: &str| whole(at(entry, path)).unwrap_or(0).min(u64::from(u32::MAX));
    let (up, down) = (votes("/vote_data/votes_up"), votes("/vote_data/votes_down"));
    Some(Guide {
        id,
        title: one_line("/title", LONGEST_TITLE)?,
        summary: one_line("/short_description", LONGEST_SUMMARY).or_else(|| one_line("/file_description", LONGEST_SUMMARY)),
        author: text(entry, "/creator").filter(|id| is_id(id)),
        picture: text(entry, "/preview_url").and_then(|address| address_under(&address, PICTURES_FROM)),
        liked: (up + down >= ENOUGH_VOTES).then(|| (up * 100 / (up + down)) as u8),
        updated: moment(at(entry, "/time_updated")).filter(|at| *at > 0).and_then(time::iso),
    })
}

/// The name each person shows on Steam.
pub fn read_names(answer: &Value) -> HashMap<String, String> {
    let name = |one: &Value| Some((text(one, "/steamid")?, text(one, "/personaname")?.chars().take(100).collect()));
    list(answer, "/response/players").iter().filter_map(name).collect()
}

/// Where each of a guide's pictures is, by its number.
pub fn read_pictures(answer: &Value) -> HashMap<String, String> {
    let picture = |one: &Value| Some((text(one, "/previewid")?, text(one, "/url")?));
    list(answer, "/response/publishedfiledetails/0/previews").iter().filter_map(picture).collect()
}

/// The guide's parts in order, and the body that their links and pictures are numbered in.
pub fn read_sections(answer: &Value, pictures: HashMap<String, String>) -> Result<(Vec<GuideSection>, PostBody)> {
    let mut found: Vec<&Value> = list(answer, "/response/sub_sections").iter().take(MOST_SECTIONS).collect();
    found.sort_by_key(|one| whole(at(one, "/sort_order")).unwrap_or(0));
    let mut body = PostBody::with_pictures(pictures);
    let sections: Vec<GuideSection> = found
        .into_iter()
        .filter_map(|one| {
            let title = text(one, "/title").map(|title| title.chars().take(LONGEST_TITLE).collect());
            let parts = body.section(at(one, "/description_text").as_str().unwrap_or_default());
            (title.is_some() || !parts.is_empty()).then_some(GuideSection { title, parts })
        })
        .collect();
    if sections.is_empty() { Err(Error::Other("Nothing Aether could read.")) } else { Ok((sections, body)) }
}
