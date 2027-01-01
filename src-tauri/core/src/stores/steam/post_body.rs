//! Turns the way Steam writes its posts and guides, such as "[b]New[/b]", into parts the page can draw. Nothing in a post is ever
//! used as code: anything Aether doesn't know is shown as the words it is.

use std::collections::HashMap;
use std::sync::LazyLock;

use regex::Regex;
use url::Url;

use super::posts::PICTURES;
use crate::shared::PostPart;
use crate::shop::feed::address_under;

/// Steam's own sites for pictures: the ones makers add, then the ones players do, which older guides keep on the last.
pub const PICTURES_FROM: &[&str] = &["steamstatic.com", "steamusercontent.com", "steamuserimages-a.akamaihd.net"];
/// More than any real post.
const LONGEST: usize = 200_000;
/// Deeper than any real post, so that an odd one can't use up the page's memory.
const DEEPEST: usize = 24;
const LONGEST_LABEL: usize = 80;

/// A post's words and pictures, ready to show.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct PostBody {
    pub parts: Vec<PostPart>,
    /// Where each link goes, by the number its part has.
    pub links: Vec<String>,
    /// The addresses of its pictures, by the number its part has.
    pub pictures: Vec<String>,
    /// Whether it has pictures on sites other than Steam's, which are left out.
    pub left_out: bool,
    /// Where the pictures are that it only mentions by number, as guides do.
    numbered: HashMap<String, String>,
}

struct Open {
    tag: String,
    /// The number of its link, if it's one.
    link: Option<usize>,
    inside: Vec<PostPart>,
}

/// Tags that start on a line of their own.
fn is_block(part: &PostPart) -> bool {
    !matches!(part, PostPart::Text { .. } | PostPart::Bold { .. } | PostPart::Italic { .. } | PostPart::Underline { .. } | PostPart::Struck { .. } | PostPart::Link { .. })
}

/// A secure address. Some posts still link to the older kind, which the same sites answer securely.
fn secure(address: &str) -> Option<String> {
    let address = address.trim();
    let address = address.strip_prefix("http://").map_or_else(|| address.to_owned(), |rest| format!("https://{rest}"));
    let url = Url::parse(&address).ok()?;
    (url.scheme() == "https" && url.host_str().is_some() && url.username().is_empty() && url.password().is_none()).then(|| url.into())
}

fn site(address: &str) -> String {
    let host = Url::parse(address).ok().and_then(|url| url.host_str().map(str::to_owned)).unwrap_or_default();
    host.strip_prefix("www.").map(str::to_owned).unwrap_or(host)
}

/// What follows a tag's name: `="this;full"`, `=this` or ` src="this"`.
fn value(rest: &str, name: &str) -> Option<String> {
    let rest = rest.trim();
    let after = match rest.strip_prefix('=') {
        Some(after) => after,
        None => {
            let named = format!("{name}=");
            let at = rest.match_indices(&named).find(|(at, _)| *at == 0 || rest.as_bytes()[at - 1] == b' ')?.0;
            &rest[at + named.len()..]
        }
    };
    let found = match after.strip_prefix('"') {
        Some(quoted) => quoted.split('"').next(),
        None => after.split(' ').next(),
    };
    found.map(str::to_owned).filter(|found| !found.is_empty())
}

impl PostBody {
    pub fn read(body: &str) -> Self {
        let mut page = Self::default();
        page.parts = page.section(body);
        page
    }

    pub fn with_pictures(numbered: HashMap<String, String>) -> Self {
        Self { numbered, ..Self::default() }
    }

    /// Reads one section. Its links and pictures are numbered after the ones before it.
    pub fn section(&mut self, body: &str) -> Vec<PostPart> {
        static TAG: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(r"(?i)\\([\[\]\\])|\[(/?)(\*|p|b|i|u|strike|h[1-6]|list|olist|img|url|dynamiclink|previewyoutube|video|table|tr|td|th|hr|code|c|quote|spoiler|carousel|expand|noparse|strong|em|pre|previewimg|previewicon|screenshot)((?:=|\s)[^\[\]]*)?\]").unwrap()
        });
        let body: String = body.chars().take(LONGEST).collect();
        let page = self;
        let mut open = vec![Open { tag: String::new(), link: None, inside: Vec::new() }];
        let mut from = 0;
        while let Some(found) = TAG.captures_at(&body, from) {
            let whole = found.get(0).unwrap();
            add_text(&mut open, &body[from..whole.start()]);
            from = whole.end();
            if let Some(escaped) = found.get(1) {
                add_text(&mut open, escaped.as_str());
                continue;
            }
            let tag = found[3].to_lowercase();
            let rest = found.get(4).map_or("", |rest| rest.as_str());
            if &found[2] == "/" {
                page.close(&mut open, &tag);
                continue;
            }
            // Up to its closing tag, for the ones that can hold an address instead of words.
            let mut words_inside = || {
                let end = body[from..].to_lowercase().find(&format!("[/{tag}]"));
                let (inside, after) = end.map_or(("", from), |end| (&body[from..from + end], from + end + tag.len() + 3));
                from = after;
                inside.trim().to_owned()
            };
            match tag.as_str() {
                "hr" => add(&mut open, PostPart::Rule),
                "img" => {
                    let inside = words_inside();
                    if let Some(address) = value(rest, "src").or(Some(inside)).filter(|address| !address.is_empty()) {
                        page.picture(&mut open, &address);
                    }
                }
                // Such as "=12;sizeFull,inline;map.png", by its number.
                "previewimg" | "previewicon" => {
                    words_inside();
                    let number = value(rest, "id").unwrap_or_default();
                    match number.split(';').next().and_then(|number| page.numbered.get(number)).cloned() {
                        Some(address) => page.picture(&mut open, &address),
                        None => page.left_out = true,
                    }
                }
                "screenshot" => {
                    words_inside();
                    let address = value(rest, "id").and_then(|all| all.split(';').find(|one| one.starts_with("https://")).map(str::to_owned));
                    page.picture(&mut open, &address.unwrap_or_default());
                }
                "previewyoutube" => {
                    words_inside();
                    page.youtube(&mut open, &value(rest, "id").unwrap_or_default());
                }
                "dynamiclink" => {
                    words_inside();
                    if let Some(address) = value(rest, "href").and_then(|address| secure(&address)) {
                        let short: String = address.trim_start_matches("https://").trim_end_matches('/').chars().take(LONGEST_LABEL).collect();
                        let link = page.link(address);
                        add(&mut open, PostPart::Link { link, site: site(&page.links[link]), inside: vec![PostPart::Text { text: short }] });
                    }
                }
                // Steam's own videos are only on the post's page there.
                "video" => {
                    words_inside();
                    add(&mut open, PostPart::Video { link: None });
                }
                "url" => {
                    let mut address = value(rest, "href");
                    if address.is_none() {
                        let end = body[from..].find('[').unwrap_or(0);
                        address = Some(body[from..from + end].to_owned());
                    }
                    let link = address.and_then(|address| secure(&address)).map(|address| page.link(address));
                    start(&mut open, tag, link);
                }
                "*" => {
                    // One without an end stops where the next begins.
                    let list = open.iter().rposition(|one| matches!(one.tag.as_str(), "list" | "olist"));
                    if let Some(item) = open.iter().rposition(|one| one.tag == "*").filter(|item| list.is_none_or(|list| *item > list)) {
                        while open.len() > item {
                            page.finish(&mut open);
                        }
                    }
                    start(&mut open, tag, None);
                }
                _ => start(&mut open, tag, None),
            }
        }
        add_text(&mut open, &body[from..]);
        while open.len() > 1 {
            page.finish(&mut open);
        }
        tidied(open.pop().map(|root| root.inside).unwrap_or_default())
    }

    fn link(&mut self, address: String) -> usize {
        self.links.push(address);
        self.links.len() - 1
    }

    fn picture(&mut self, open: &mut [Open], address: &str) {
        static MADE_BY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\{STEAM_CLAN(?:_LOC)?_IMAGE\}/").unwrap());
        let address = MADE_BY.replace(address, PICTURES);
        // Asking any other site would tell it what the owner is reading.
        match address_under(&address, PICTURES_FROM) {
            Some(address) => {
                self.pictures.push(address);
                add(open, PostPart::Picture { picture: self.pictures.len() - 1, src: String::new() });
            }
            None => self.left_out = true,
        }
    }

    fn youtube(&mut self, open: &mut [Open], id: &str) {
        let id = id.split(';').next().unwrap_or_default();
        if id.len() == 11 && id.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_')) {
            let link = self.link(format!("https://www.youtube.com/watch?v={id}"));
            add(open, PostPart::Video { link: Some(link) });
        }
    }

    /// Ends a tag and anything left open inside it. One that was never opened is ignored.
    fn close(&self, open: &mut Vec<Open>, tag: &str) {
        if let Some(at) = open.iter().rposition(|one| one.tag == tag).filter(|at| *at > 0) {
            while open.len() > at {
                self.finish(open);
            }
        }
    }

    fn finish(&self, open: &mut Vec<Open>) {
        let Some(Open { tag, link, inside }) = open.pop() else { return };
        let mut inside = tidied(inside);
        // Only some things can be in a list or a table, and what is left is spaces.
        match tag.as_str() {
            "list" | "olist" => inside.retain(|part| matches!(part, PostPart::Item { .. })),
            "table" => inside.retain(|part| matches!(part, PostPart::Row { .. })),
            "tr" => inside.retain(|part| matches!(part, PostPart::Cell { .. })),
            _ => {}
        }
        // Older posts leave empty paragraphs as gaps, which the page makes itself. A table still needs its empty cells.
        if inside.is_empty() && !matches!(tag.as_str(), "td" | "th") {
            return;
        }
        let part = match tag.as_str() {
            "b" | "strong" => PostPart::Bold { inside },
            "i" | "em" => PostPart::Italic { inside },
            "u" => PostPart::Underline { inside },
            "strike" => PostPart::Struck { inside },
            "h1" | "h2" => PostPart::Heading { level: 2, inside },
            "h3" | "h4" | "h5" | "h6" => PostPart::Heading { level: 3, inside },
            "list" => PostPart::List { ordered: false, inside },
            "olist" => PostPart::List { ordered: true, inside },
            "*" => PostPart::Item { inside },
            "table" => PostPart::Table { inside },
            "tr" => PostPart::Row { inside },
            "td" => PostPart::Cell { head: false, inside },
            "th" => PostPart::Cell { head: true, inside },
            "quote" => PostPart::Quote { inside },
            "spoiler" => PostPart::Spoiler { inside },
            "url" => match link {
                Some(link) => PostPart::Link { link, site: site(&self.links[link]), inside },
                None => return inside.into_iter().for_each(|part| add(open, part)),
            },
            _ => PostPart::Paragraph { inside },
        };
        add(open, part);
    }
}

fn start(open: &mut Vec<Open>, tag: String, link: Option<usize>) {
    if open.len() < DEEPEST {
        open.push(Open { tag, link, inside: Vec::new() });
    }
}

fn add(open: &mut [Open], part: PostPart) {
    if let Some(last) = open.last_mut() {
        last.inside.push(part);
    }
}

fn add_text(open: &mut [Open], words: &str) {
    let Some(last) = open.last_mut().filter(|_| !words.is_empty()) else { return };
    match last.inside.last_mut() {
        Some(PostPart::Text { text }) => text.push_str(words),
        _ => last.inside.push(PostPart::Text { text: words.replace('\r', "") }),
    }
}

/// Takes off the empty lines beside anything that starts on its own line, and at both ends.
fn tidied(parts: Vec<PostPart>) -> Vec<PostPart> {
    let blocks: Vec<bool> = parts.iter().map(is_block).collect();
    let count = parts.len();
    // Only words that are alone or beside a block lose their spaces, so "a [b]b[/b] c" keeps both.
    let has_block = blocks.contains(&true);
    parts
        .into_iter()
        .enumerate()
        .filter_map(|(at, part)| match part {
            PostPart::Text { text } => {
                let mut text = text.as_str();
                if if at == 0 { has_block || count == 1 } else { blocks[at - 1] } {
                    text = text.trim_start();
                }
                if if at + 1 == count { has_block || count == 1 } else { blocks[at + 1] } {
                    text = text.trim_end();
                }
                (!text.is_empty()).then(|| PostPart::Text { text: text.to_owned() })
            }
            part => Some(part),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn parts(body: &str) -> Value {
        serde_json::to_value(PostBody::read(body).parts).unwrap()
    }

    fn text(words: &str) -> Value {
        json!({ "kind": "text", "text": words })
    }

    #[test]
    fn reads_words_headings_and_lists() {
        assert_eq!(
            parts("[h1]New[/h1]\n[p]One [b]two[/b] three[/p][p][/p][list]\n[*]a\n[*][p]b[/p][/*]\n[/list]\nEnd"),
            json!([
                { "kind": "heading", "level": 2, "inside": [text("New")] },
                { "kind": "paragraph", "inside": [text("One "), { "kind": "bold", "inside": [text("two")] }, text(" three")] },
                { "kind": "list", "ordered": false, "inside": [{ "kind": "item", "inside": [text("a")] }, { "kind": "item", "inside": [{ "kind": "paragraph", "inside": [text("b")] }] }] },
                text("End"),
            ])
        );
    }

    #[test]
    fn keeps_a_list_inside_a_list() {
        let inner = json!({ "kind": "list", "ordered": true, "inside": [{ "kind": "item", "inside": [text("b")] }] });
        assert_eq!(parts("[list][*]a[olist][*]b[/olist][*]c[/list]")[0]["inside"], json!([{ "kind": "item", "inside": [text("a"), inner] }, { "kind": "item", "inside": [text("c")] }]));
    }

    #[test]
    fn shows_anything_it_doesnt_know_as_words() {
        for words in ["[ MAPS ] and [redacted]", "<script>alert(1)</script>", "[script]x[/script]"] {
            assert_eq!(parts(words), json!([text(words)]));
        }
        assert_eq!(parts("\\[b]not bold\\[/b]"), json!([text("[b]not bold[/b]")]));
        assert_eq!(parts("[/b]a[b]b"), json!([text("a"), { "kind": "bold", "inside": [text("b")] }]));
    }

    #[test]
    fn only_links_to_secure_pages() {
        let page = PostBody::read("[url=\"http://www.example.com/a\"]a[/url] [url]https://b.example/[/url] [url=steam://run/1]c[/url] [url=javascript:x]d[/url] [url=\"C:\\\\x.exe\"]e[/url]");
        assert_eq!(page.links, ["https://www.example.com/a", "https://b.example/"]);
        assert_eq!(serde_json::to_value(&page.parts[0]).unwrap(), json!({ "kind": "link", "link": 0, "site": "example.com", "inside": [text("a")] }));
        assert_eq!(PostBody::read("[dynamiclink href=\"https://www.twitch.tv/x\"][/dynamiclink]").links, ["https://www.twitch.tv/x"]);
    }

    #[test]
    fn only_shows_pictures_from_steam() {
        let page = PostBody::read("[img src=\"{STEAM_CLAN_IMAGE}/7/a.png\"][/img][img]{STEAM_CLAN_IMAGE}/7/b.gif[/img]");
        assert_eq!(page.pictures, ["https://clan.fastly.steamstatic.com/images/7/a.png", "https://clan.fastly.steamstatic.com/images/7/b.gif"]);
        assert!(!page.left_out);
        let page = PostBody::read("[p][img]https://i.imgur.com/x.png[/img]Words[/p]");
        assert!(page.pictures.is_empty() && page.left_out);
        assert_eq!(serde_json::to_value(page.parts).unwrap(), json!([{ "kind": "paragraph", "inside": [text("Words")] }]));
    }

    #[test]
    fn finds_a_guides_pictures_by_number() {
        let mut page = PostBody::with_pictures([("12", "https://images.steamusercontent.com/ugc/1/a/"), ("13", "https://example.com/b.png")].map(|(number, address)| (number.to_owned(), address.to_owned())).into());
        assert_eq!(page.section("[previewimg=12;sizeFull,inline;my map.png][/previewimg]").len(), 1);
        assert!(!page.left_out);
        // One that isn't known, one on another site, and one that isn't there.
        for other in ["[previewicon=99;sizeThumb;a.png][/previewicon]", "[previewimg=13;sizeFull;b.png][/previewimg]", "[screenshot=1;sizeFull;https://example.com/c.png][/screenshot]"] {
            page.left_out = false;
            assert!(page.section(other).is_empty() && page.left_out);
        }
        assert_eq!(page.section("[screenshot=1;sizeFull;https://images.steamusercontent.com/ugc/2/b/][/screenshot]").len(), 1);
        assert_eq!(page.pictures, ["https://images.steamusercontent.com/ugc/1/a/", "https://images.steamusercontent.com/ugc/2/b/"]);
    }

    #[test]
    fn links_to_videos() {
        let page = PostBody::read("[previewyoutube=\"abcdefghi-1;full\"][/previewyoutube][previewyoutube=bad&x=1;full][/previewyoutube]");
        assert_eq!((page.parts.len(), page.links), (1, vec!["https://www.youtube.com/watch?v=abcdefghi-1".to_owned()]));
    }

    #[test]
    fn reads_tables_and_survives_odd_posts() {
        assert_eq!(parts("[table][tr][th]A[/th][td][/td][/tr][/table]")[0]["inside"][0]["inside"], json!([{ "kind": "cell", "head": true, "inside": [text("A")] }, { "kind": "cell", "head": false, "inside": [] }]));
        for odd in ["[b]".repeat(5000), "[*]".repeat(5000), "[/list][/p]".repeat(500), "[img][url][list".into(), "[url]é[img]é".into()] {
            PostBody::read(&odd);
        }
    }
}
