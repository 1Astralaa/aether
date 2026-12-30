//! What a store gives about the games it sells. Everything a store sends is untrusted.

use std::sync::LazyLock;

use indexmap::IndexMap;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use url::Url;

use crate::json::number;
use crate::makers::Makers;
use crate::shared::{Reviews, StoreId};
use crate::shop::tags::Tag;
use crate::{Result, time};

/// One game for sale at one store, in pounds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    /// The store's id for the game.
    pub store_id: String,
    pub name: String,
    pub pence: u32,
    /// The game's own page on the store's site.
    pub page: String,
    /// Where the store keeps its picture, or None.
    pub picture: Option<String>,
    /// The ids of the tags in `shop/tags.rs` that the store gives it.
    #[serde(skip)]
    pub tags: Vec<&'static str>,
    #[serde(skip)]
    pub makers: Makers,
}

/// What a store says about one game. Pictures are addresses on the store's sites.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct About {
    pub description: Option<String>,
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
    pub released: Option<String>,
    pub reviews: Option<Reviews>,
    pub hero: Option<String>,
    pub screenshots: Vec<String>,
}

/// What a game costs now, by the store's own id for it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Priced {
    pub store_id: String,
    pub pence: u32,
    /// The usual price, or None if the store didn't say.
    pub was: Option<u32>,
}

#[derive(Default)]
pub struct Page {
    pub offers: Vec<Offer>,
    /// Whether the store has another page after this one.
    pub more: bool,
    /// What the store is giving away, or None if it doesn't say.
    pub giveaways: Option<Vec<Giveaway>>,
}

/// One game that a store gives away for a while, now or soon. Whoever gets it in that time keeps it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Giveaway {
    pub store_id: String,
    /// In milliseconds, like `ends`.
    pub starts: i64,
    pub ends: i64,
}

/// What a store says about a developer or publisher. The picture is an address on the store's sites.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct AboutMaker {
    pub description: Option<String>,
    pub picture: Option<String>,
}

pub struct Made {
    pub page: Page,
    /// Only with the first page, and only from a store that says anything about who makes its games.
    pub about: Option<AboutMaker>,
}

/// Asks for one address through the network gate, and gives back what it says.
pub type Ask<'a> = &'a dyn Fn(&str) -> Result<Value>;

pub type Search = fn(Ask, &str) -> Result<Vec<Offer>>;

/// One page of games with some tags, or None if the store has no way to ask for any of them. The first page is 0.
/// Some stores can only be asked for one or two at once, so the games may not have the rest.
pub type Tagged = fn(Ask, &[&Tag], u32) -> Result<Option<Page>>;

/// One page of the games a developer or publisher has, by name. The first page is 0. It may have games by others too.
pub type MadeBy = fn(Ask, &str, u32) -> Result<Made>;

/// What these games cost now, by the store's own ids. Leaves out any that aren't for sale, and fails if the answer makes no sense.
pub type Prices = fn(Ask, &[String]) -> Result<Vec<Priced>>;

/// Every store's games for sale come through this, so one failing never breaks the others.
pub struct StoreFeed {
    pub id: StoreId,
    /// The sites its game pages may be on.
    pub page_hosts: &'static [&'static str],
    /// The sites its pictures may come from, including anything under them.
    pub picture_hosts: &'static [&'static str],
    /// One page of the store's games, most popular first. The first page is 0.
    pub browse: fn(Ask, u32) -> Result<Page>,
    /// Games matching a name, or None if the store can't be searched.
    pub search: Option<Search>,
    /// Games with some tags, or None if the store can't be asked.
    pub tagged: Option<Tagged>,
    /// Games by one developer or publisher, or None if the store can't be asked.
    pub made_by: Option<MadeBy>,
    /// The prices of some games, or None if the store can't be asked about just those.
    pub prices: Option<Prices>,
    /// More about one game, by the store's own id.
    pub about: fn(Ask, &str) -> Result<About>,
}

/// Every one of these that is really some text.
pub fn names<'a>(values: impl IntoIterator<Item = &'a Value>) -> Vec<String> {
    values.into_iter().filter_map(crate::json::words).collect()
}

/// Text made safe to put in an address.
pub fn encoded(text: &str) -> String {
    const UNSAFE: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'_').remove(b'.').remove(b'!').remove(b'~').remove(b'*').remove(b'\'').remove(b'(').remove(b')');
    utf8_percent_encode(text, UNSAFE).to_string()
}

const LONGEST: usize = 40_000;

fn entity(name: &str) -> Option<char> {
    Some(match name.to_lowercase().as_str() {
        "amp" => '&',
        "lt" => '<',
        "gt" => '>',
        "quot" => '"',
        "apos" | "rsquo" => '’',
        "nbsp" => ' ',
        "ndash" => '–',
        "mdash" => '—',
        "hellip" => '…',
        "lsquo" => '‘',
        "rdquo" => '”',
        "ldquo" => '“',
        "bull" => '•',
        "trade" => '™',
        "reg" => '®',
        "copy" => '©',
        _ => return None,
    })
}

/// A store's description as plain text: no pictures, links or styling, with a blank line between paragraphs.
pub fn plain(description: Option<&str>) -> Option<String> {
    static STEPS: LazyLock<[(Regex, &str); 5]> = LazyLock::new(|| {
        [
            (r"(?i)<script\b[^<]*</script>|<style\b[^<]*</style>|\r", ""),
            (r"(?i)<br\b[^<>]*>", "\n"),
            (r"(?i)<li\b[^<>]*>|\[\*\]", "\n• "),
            (r"(?i)</?(?:p|div|ul|ol|h\d|hr)\b[^<>]*>|\[/?(?:p|h\d|list|olist|hr|table|tr)\b[^\[\]]*\]", "\n\n"),
            (r"(?i)<[^<>]*>|\[/?(?:b|i|u|s|strike|img|url|video|previewyoutube|quote|code|spoiler|noparse|td|th|c|dynamiclink|carousel|expand)\b[^\[\]]*\]|\[/\*\]", ""),
        ]
        .map(|(find, with)| (Regex::new(find).unwrap(), with))
    });
    static ENTITY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"&(?:#(\d{1,6})|([A-Za-z]{2,6}));").unwrap());
    static SPACES: LazyLock<[(Regex, &str); 5]> = LazyLock::new(|| {
        [(r"[^\S\n]+", " "), (r" ?\n ?", "\n"), (r"\n{2,}• ", "\n• "), (r"•\s+", "• "), (r"\n{3,}", "\n\n")].map(|(find, with)| (Regex::new(find).unwrap(), with))
    });

    let tidy = |text: String, steps: &[(Regex, &str)]| steps.iter().fold(text, |text, (find, with)| find.replace_all(&text, *with).into_owned());
    let words = tidy(description?.chars().take(LONGEST).collect(), &*STEPS);
    let words = ENTITY.replace_all(&words, |found: &regex::Captures| {
        let letter = match (found.get(1), found.get(2)) {
            (Some(code), _) => code.as_str().parse().ok().and_then(char::from_u32),
            (_, Some(name)) => entity(name.as_str()),
            _ => None,
        };
        letter.map_or_else(|| found[0].to_owned(), String::from)
    });
    let words = tidy(words.into_owned(), &*SPACES);
    Some(words.trim().to_owned()).filter(|words| !words.is_empty())
}

/// A date a store gave, as seconds or as text, in milliseconds.
pub fn moment(date: &Value) -> Option<i64> {
    match date {
        Value::Number(seconds) => Some((seconds.as_f64()? * 1000.0) as i64),
        Value::String(date) => time::parse(date),
        _ => None,
    }
}

/// A date games could really have come out on, or None.
pub fn released(date: &Value) -> Option<String> {
    // 1975 to 2050. Stores use dates far in the future or past to mean there isn't one.
    moment(date).filter(|at| (157_766_400_000..2_524_608_000_000).contains(at)).and_then(time::iso)
}

#[derive(Clone, Copy)]
pub enum Unit {
    Pounds,
    Pence,
}

/// A whole number of pence, or None for anything that isn't a sensible price in pounds.
pub fn pence(amount: &Value, currency: &Value, unit: Unit) -> Option<u32> {
    if currency != "GBP" {
        return None;
    }
    let value = (number(amount)? * if matches!(unit, Unit::Pounds) { 100.0 } else { 1.0 }).round();
    (0.0..100_000.0).contains(&value).then_some(value as u32)
}

/// Keeps the first of any game listed twice.
pub fn once(offers: impl IntoIterator<Item = Option<Offer>>) -> Vec<Offer> {
    let mut found = IndexMap::new();
    for offer in offers.into_iter().flatten() {
        found.entry(offer.store_id.clone()).or_insert(offer);
    }
    found.into_values().collect()
}

/// A secure address on exactly one of these sites, or None.
pub fn address_on(address: &str, hosts: &[&str]) -> Option<String> {
    checked(address, |site| hosts.contains(&site))
}

/// The same, but also allowing anything under these sites, such as "images.gog.com" for "gog.com".
pub fn address_under(address: &str, hosts: &[&str]) -> Option<String> {
    checked(address, |site| hosts.iter().any(|host| site.strip_suffix(host).is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))))
}

fn checked(address: &str, allowed: impl Fn(&str) -> bool) -> Option<String> {
    let url = if address.starts_with("//") { Url::parse(&format!("https:{address}")) } else { Url::parse(address) }.ok()?;
    let secure = url.scheme() == "https" && url.port().is_none() && url.username().is_empty() && url.password().is_none();
    (secure && allowed(url.host_str()?)).then(|| url.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_accepts_sensible_prices_in_pounds() {
        assert_eq!(pence(&json!("14.99"), &json!("GBP"), Unit::Pounds), Some(1499));
        assert_eq!(pence(&json!(1999), &json!("GBP"), Unit::Pence), Some(1999));
        for (amount, currency) in
            [(json!("14.99"), "USD"), (json!(""), "GBP"), (json!(null), "GBP"), (json!(-1), "GBP"), (json!("x"), "GBP"), (json!("inf"), "GBP"), (json!(1e9), "GBP")]
        {
            assert_eq!(pence(&amount, &json!(currency), Unit::Pence), None);
        }
    }

    #[test]
    fn only_accepts_secure_addresses_on_the_stores_sites() {
        assert_eq!(address_under("//a.gog.com/x", &["gog.com"]).as_deref(), Some("https://a.gog.com/x"));
        assert_eq!(address_on("https://a.gog.com/x", &["gog.com"]), None);
        for bad in ["http://gog.com/", "https://evilgog.com/", "https://gog.com.evil.example/", "https://user@gog.com/", "https://gog.com:8443/", "javascript:alert(1)", "nonsense"]
        {
            assert_eq!(address_under(bad, &["gog.com"]), None, "{bad}");
        }
    }

    #[test]
    fn turns_a_stores_styling_into_plain_text() {
        let words = |text| plain(Some(text));
        assert_eq!(words("<h4>Title</h4><p>One<br>two&nbsp;three</p><ul><li>a</li><li>b</li></ul><img src=\"x\">").as_deref(), Some("Title\n\nOne\ntwo three\n• a\n• b"));
        assert_eq!(words("A [redacted] file &unknown; &#8211;").as_deref(), Some("A [redacted] file &unknown; –"));
        assert_eq!(words("[img src=\"x\"][/img]"), None);
    }

    #[test]
    fn only_believes_dates_games_could_have_come_out_on() {
        assert_eq!(released(&json!("0001-01-01T00:00:00Z")), None);
        assert_eq!(released(&json!("2022-11-14T18:00:00.0000000Z")).as_deref(), Some("2022-11-14T18:00:00.000Z"));
        assert_eq!(released(&json!("1999-06-01")).as_deref(), Some("1999-06-01T00:00:00.000Z"));
        assert_eq!(released(&json!(1691074826)).as_deref(), Some("2023-08-03T15:00:26.000Z"));
        assert_eq!(released(&Value::Null), None);
    }
}
