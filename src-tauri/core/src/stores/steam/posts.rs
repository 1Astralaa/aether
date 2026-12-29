//! What a game's makers post about it on Steam: update notes, videos and other news.

use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::json::{at, list, text, whole};
use crate::shared::PostKind;
use crate::shop::feed::{moment, plain};
use crate::{Error, Result, time};

/// The sites its pictures may come from, including anything under them.
pub const PICTURE_HOSTS: &[&str] = super::shop::FEED.picture_hosts;
pub(super) const PICTURES: &str = "https://clan.fastly.steamstatic.com/images/";
/// Enough to have the latest few after leaving some out.
const HOW_MANY: usize = 8;
const LONGEST_TITLE: usize = 200;
const LONGEST_SUMMARY: usize = 200;

/// One post, as it is saved.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Post {
    /// Steam's id for it, which is only digits.
    pub id: String,
    pub title: String,
    pub summary: Option<String>,
    pub kind: PostKind,
    pub video: bool,
    /// An address on Steam's sites.
    pub picture: Option<String>,
    pub at: String,
    /// When there is nothing left to watch. Only for something live.
    pub ends: Option<String>,
    /// The whole post, as Steam writes it. None if it was saved before Aether could show it.
    #[serde(default)]
    pub body: Option<String>,
}

/// The unofficial address Steam's own news pages use. No sign-in or key.
pub fn address(app_id: u32) -> String {
    format!("https://store.steampowered.com/events/ajaxgetpartnereventspageable/?clan_accountid=0&appid={app_id}&offset=0&count={HOW_MANY}&l=english")
}

/// The post's own page.
pub fn page(app_id: u32, post: &str) -> String {
    format!("https://store.steampowered.com/news/app/{app_id}/view/{post}")
}

pub fn read(answer: &Value) -> Result<Vec<Post>> {
    let events = at(answer, "/events").as_array().ok_or(Error::Other("Nothing Aether could read."))?;
    Ok(events.iter().filter_map(post).collect())
}

fn post(event: &Value) -> Option<Post> {
    let id = text(event, "/gid").filter(|id| id.len() <= 20 && id.bytes().all(|c| c.is_ascii_digit()))?;
    let is = |path: &str| whole(at(event, path)).is_some_and(|mark| mark > 0);
    let tags: Vec<&str> = list(event, "/announcement_body/tags").iter().filter_map(Value::as_str).collect();
    // Steam's own mark for posts to leave out of its library, such as asking for votes. Moderators can add it too.
    let left_out = tags.iter().any(|tag| tag.ends_with("hide_library_overview"));
    if is("/hidden") || is("/unlisted") || !is("/published") || left_out {
        return None;
    }
    let title: String = plain(text(event, "/event_name").as_deref())?.chars().take(LONGEST_TITLE).collect();
    let posted = time::iso(moment(at(event, "/announcement_body/posttime")).filter(|at| *at > 0)?)?;
    // More about it is kept as JSON inside the JSON.
    let more: Value = text(event, "/jsondata").and_then(|json| serde_json::from_str(&json).ok()).unwrap_or_default();
    let body = text(event, "/announcement_body/body").unwrap_or_default();
    // Steam's own numbers: small, regular and major updates, then a broadcast.
    let kind = match whole(at(event, "/event_type")) {
        Some(12..=14) => PostKind::Update,
        _ if tags.contains(&"patchnotes") => PostKind::Update,
        Some(11) => PostKind::Stream,
        _ => PostKind::News,
    };
    Some(Post {
        id,
        title,
        // The first of each list is in English.
        summary: summary(&text(&more, "/localized_summary/0").unwrap_or_else(|| body.clone())),
        kind,
        video: body.contains("[previewyoutube") || body.contains("[video"),
        picture: picture(event, &more),
        at: posted,
        body: Some(body),
        ends: moment(at(event, "/rtime32_end_time")).filter(|at| kind == PostKind::Stream && *at > 0).and_then(time::iso),
    })
}

/// Steam gives the maker's number and the picture's name apart.
fn picture(event: &Value, more: &Value) -> Option<String> {
    static NAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[0-9a-f]{40}\.(?:png|jpe?g|webp)$").unwrap());
    let maker = text(event, "/announcement_body/clanid").filter(|id| id.bytes().all(|c| c.is_ascii_digit()))?;
    let name = ["/localized_capsule_image/0", "/localized_title_image/0"].iter().filter_map(|kind| text(more, kind)).find(|name| NAME.is_match(name))?;
    Some(format!("{PICTURES}{maker}/{name}"))
}

/// How a post starts, on one line, without its pictures, videos or styling.
fn summary(body: &str) -> Option<String> {
    static LEFT_OUT: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)\[img\b[^\[\]]*\][^\[\]]*\[/img\]|\{STEAM_CLAN[A-Z_]*\}\S*|\[/?(?:strong|em|color|size|center|sticker|emoticon|column|row|hr)\b[^\[\]]*\]").unwrap()
    });
    let words = plain(Some(&LEFT_OUT.replace_all(body, " ")))?.replace("\\[", "[").replace("\\]", "]");
    let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
    if words.chars().count() <= LONGEST_SUMMARY {
        return Some(words).filter(|words| !words.is_empty());
    }
    let start: String = words.chars().take(LONGEST_SUMMARY).collect();
    let whole_words = start.rsplit_once(' ').map_or(start.as_str(), |(start, _)| start);
    Some(format!("{}…", whole_words.trim_end_matches([',', '.', ' '])))
}
