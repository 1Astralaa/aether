//! Guides that players have written about the owner's games on Steam. They are only asked for when the owner opens them,
//! and only kept until Aether closes.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::Value;

use crate::accounts::Accounts;
use crate::net::{NetworkGate, Request};
use crate::shared::{ActionResult, Community, GuideCard, GuideList, GuidePage, GuideSection, PostPart, StoreId};
use crate::shop::OpenAddress;
use crate::shop::pictures::Pictures;
use crate::stores::steam::guides::{self, Guide};
use crate::stores::steam::post_body::PostBody;
use crate::time::{Clock, HOUR};
use crate::turns::lock;
use crate::{Error, Result};

const WAIT: Duration = Duration::from_secs(20);
/// How long an answer is used before asking again.
pub const KEEP_FOR: i64 = HOUR;
/// Enough to go back and forth between, without filling the memory.
const MOST_KEPT: usize = 30;

/// The id of each store's copy of a game, such as "steam:440".
type Copies = Box<dyn Fn(&str) -> Vec<String> + Send + Sync>;

/// Each guide with the name of whoever wrote it, if Steam gave it.
type Named = Vec<(Guide, Option<String>)>;

struct Kept<T> {
    at: i64,
    value: T,
}

#[derive(Clone)]
struct Whole {
    sections: Vec<GuideSection>,
    body: PostBody,
}

pub struct Guides {
    gate: Arc<NetworkGate>,
    accounts: Arc<Accounts>,
    copies: Copies,
    pictures: Pictures,
    open: OpenAddress,
    clock: Clock,
    /// By the game and the words looked for.
    lists: Mutex<HashMap<(u32, String), Kept<Named>>>,
    whole: Mutex<HashMap<String, Kept<Whole>>>,
}

fn keep<K: std::hash::Hash + Eq + Clone, T>(kept: &Mutex<HashMap<K, Kept<T>>>, key: K, value: T, at: i64) {
    let mut kept = lock(kept);
    if kept.len() >= MOST_KEPT && let Some(oldest) = kept.iter().min_by_key(|(_, one)| one.at).map(|(key, _)| key.clone()) {
        kept.remove(&oldest);
    }
    kept.insert(key, Kept { at, value });
}

impl Guides {
    pub fn new(gate: Arc<NetworkGate>, accounts: Arc<Accounts>, copies: Copies, pictures: Pictures, open: OpenAddress, clock: Clock) -> Self {
        // Left from the last time Aether was open.
        pictures.keep_only([]);
        Self { gate, accounts, copies, pictures, open, clock, lists: Mutex::default(), whole: Mutex::default() }
    }

    pub fn pictures(&self) -> &Pictures {
        &self.pictures
    }

    fn steam_id(&self, game: &str) -> Option<u32> {
        (self.copies)(game).iter().find_map(|copy| copy.strip_prefix("steam:")?.parse().ok())
    }

    fn is_fresh(&self, at: i64) -> bool {
        (0..KEEP_FOR).contains(&((self.clock)() - at))
    }

    /// Asks Steam with the owner's key, which goes in a header so that it's never part of an address.
    fn ask(&self, key: &str, address: &str, reason: &str) -> Result<Value> {
        let answer = self.gate.request(Request { headers: vec![("x-webapi-key", key.to_owned())], ..Request::new(address, reason, WAIT) })?;
        match answer.status {
            401 | 403 => Err(Error::Account("Steam didn’t accept your key for this.".into())),
            429 => Err(Error::Account("Steam asked Aether to slow down. Wait an hour, then try again.".into())),
            _ if answer.ok() => answer.json(),
            _ => Err(Error::Other("Steam isn’t answering properly.")),
        }
    }

    /// Only ever uses words written here, because another error's words could hold the key.
    fn explain(&self, error: &Error) -> String {
        match error {
            Error::Account(words) => words.clone(),
            _ if !self.gate.online() => "Aether is Offline, so it can’t ask Steam for guides. Switch to Online at the top to see them.".into(),
            _ => "Steam couldn’t be reached, or gave an answer Aether can’t read. Try again in a few minutes.".into(),
        }
    }

    /// The best guides about a game, or the ones that fit `words`.
    pub fn list(&self, game: &str, words: &str) -> GuideList {
        let Some(id) = self.steam_id(game) else { return GuideList { problem: Some("Aether can’t find this game on Steam.".into()), ..GuideList::default() } };
        let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
        let place = (id, words.to_lowercase());
        if let Some(saved) = lock(&self.lists).get(&place).filter(|saved| self.is_fresh(saved.at)) {
            return self.show(&saved.value);
        }
        if self.accounts.is_missing(StoreId::Steam) {
            return GuideList { connect: true, ..GuideList::default() };
        }
        let found = self.accounts.with_key(StoreId::Steam, |key| {
            let look = |english| guides::read_list(&self.ask(key, &guides::list_address(id, &words, english), "Looked for guides")?);
            let mut found = look(true)?;
            if found.is_empty() {
                // Some games only have them in other languages.
                found = look(false)?;
            }
            let mut authors: Vec<&str> = found.iter().filter_map(|guide| guide.author.as_deref()).collect();
            authors.sort_unstable();
            authors.dedup();
            // Without their names, the guides are still worth showing.
            let names = if authors.is_empty() { HashMap::new() } else { self.ask(key, &guides::names_address(&authors), "Checked who wrote guides").map(|answer| guides::read_names(&answer)).unwrap_or_default() };
            Ok(found.into_iter().map(|guide| (names.get(guide.author.as_deref().unwrap_or_default()).cloned(), guide)).map(|(name, guide)| (guide, name)).collect::<Vec<_>>())
        });
        match found {
            Ok(found) => {
                let shown = self.show(&found);
                keep(&self.lists, place, found, (self.clock)());
                shown
            }
            Err(error) => GuideList { problem: Some(self.explain(&error)), ..GuideList::default() },
        }
    }

    fn show(&self, found: &[(Guide, Option<String>)]) -> GuideList {
        let card = |(guide, author): &(Guide, Option<String>)| GuideCard {
            id: guide.id.clone(),
            title: guide.title.clone(),
            summary: guide.summary.clone(),
            author: author.clone(),
            picture: guide.picture.as_deref().map(|picture| self.pictures.show(picture)),
            liked: guide.liked,
            updated: guide.updated.clone(),
        };
        GuideList { guides: found.iter().map(card).collect(), ..GuideList::default() }
    }

    fn is_listed(&self, guide: &str) -> bool {
        lock(&self.lists).values().any(|list| list.value.iter().any(|(one, _)| one.id == guide))
    }

    /// A whole guide, to read in Aether. Only one that Steam listed.
    pub fn read(&self, guide: &str) -> GuidePage {
        let failed = |problem: String| GuidePage { problem: Some(problem), ..GuidePage::default() };
        if !self.is_listed(guide) {
            return failed("Aether can’t find that guide any more. Go back, then open it again.".into());
        }
        let saved = lock(&self.whole).get(guide).filter(|saved| self.is_fresh(saved.at)).map(|saved| saved.value.clone());
        let found = saved.map_or_else(|| self.load(guide), Ok);
        match found {
            Ok(Whole { mut sections, body }) => {
                for section in &mut sections {
                    self.with_pictures(&mut section.parts, &body.pictures);
                }
                GuidePage { sections, left_out: body.left_out, problem: None }
            }
            Err(error) => failed(self.explain(&error)),
        }
    }

    fn load(&self, guide: &str) -> Result<Whole> {
        let (sections, body) = self.accounts.with_key(StoreId::Steam, |key| {
            let answer = self.ask(key, &guides::sections_address(guide), "Opened a guide")?;
            // Without these, the words are still worth reading.
            let pictures = self.ask(key, &guides::pictures_address(guide), "Looked for a guide’s pictures").map(|answer| guides::read_pictures(&answer)).unwrap_or_default();
            guides::read_sections(&answer, pictures)
        })?;
        let whole = Whole { sections, body };
        keep(&self.whole, guide.to_owned(), whole.clone(), (self.clock)());
        Ok(whole)
    }

    fn with_pictures(&self, parts: &mut [PostPart], pictures: &[String]) {
        for part in parts {
            if let PostPart::Picture { picture, src } = part {
                *src = self.pictures.show(&pictures[*picture]);
            }
            self.with_pictures(part.inside_mut(), pictures);
        }
    }

    fn open_page(&self, page: Option<String>, opened: &str) -> ActionResult {
        let Some(page) = page else { return ActionResult::failed("Aether can’t find that page any more. Go back, then try again.") };
        match (self.open)(&page) {
            Ok(()) => ActionResult::worked(format!("Opened {opened} in your browser.")),
            Err(_) => ActionResult::failed("The page didn’t open. Try again."),
        }
    }

    /// Opens a guide on Steam's site in the owner's browser. Only one that Steam listed.
    pub fn open(&self, guide: &str) -> ActionResult {
        self.open_page(self.is_listed(guide).then(|| guides::page(guide)), "the guide")
    }

    /// Opens one of a guide's links in the owner's browser. Only one that is in the guide, by its number.
    pub fn open_link(&self, guide: &str, link: usize) -> ActionResult {
        let address = lock(&self.whole).get(guide).and_then(|saved| saved.value.body.links.get(link).cloned());
        self.open_page(address, "the link")
    }

    /// Opens a part of the game's community on Steam's site in the owner's browser.
    pub fn open_community(&self, game: &str, part: Community) -> ActionResult {
        let (path, name) = match part {
            Community::Guides => ("guides", "the game’s guides"),
            Community::Discussions => ("discussions", "the game’s discussions"),
        };
        self.open_page(self.steam_id(game).map(|id| guides::community(id, path)), name)
    }
}
