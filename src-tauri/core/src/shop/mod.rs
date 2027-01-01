pub mod feed;
mod giveaways;
pub mod pictures;
pub mod tags;
mod viewed;
pub mod wishlist;

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use indexmap::IndexMap;
use rusqlite::Row;
use serde_json::Value;
use url::Url;

use self::feed::{About, AboutMaker, Offer, Page, StoreFeed, address_on, address_under};
use self::pictures::Pictures;
use self::tags::Tag;
use crate::database::Database;
use crate::makers::{Makers, same_maker};
use crate::net::{NetworkGate, Request};
use crate::same_name::same_name;
use crate::shared::{ActionResult, LibraryGame, MakerCheck, StoreCheck, StoreData, StoreGame, StoreId, StoreMaker, StorePage, StorePrice, TagCheck};
use crate::time::{self, Clock, DAY, HOUR};
use crate::turns::{each, lock};
use crate::{Error, Result};

const WAIT: Duration = Duration::from_secs(15);
/// How long a store's list is used before asking for it again.
pub const KEEP_FOR: i64 = 6 * HOUR;
/// How long a description is used before asking for it again. They rarely change.
pub const KEEP_ABOUT_FOR: i64 = 7 * DAY;
pub const LONGEST_SEARCH: usize = 100;
/// More than any company's name.
pub const LONGEST_MAKER: usize = 200;
/// The stores to ask for a description, the ones that say the most first.
const DESCRIBED_BEST_BY: [StoreId; 4] = [StoreId::Steam, StoreId::Gog, StoreId::Xbox, StoreId::Epic];
const SCREENSHOTS: usize = 6;

pub type OpenAddress = Arc<dyn Fn(&str) -> Result<()> + Send + Sync>;
type Library = Box<dyn Fn() -> Vec<LibraryGame> + Send + Sync>;

#[derive(Clone)]
struct SavedOffer {
    store: StoreId,
    offer: Offer,
    checked_at: String,
}

struct Place {
    next: u32,
    more: bool,
    checked_at: String,
}

type Found = Vec<(StoreId, Vec<Offer>)>;
/// The next page at each store and whether there is one.
type Places = HashMap<StoreId, (u32, bool)>;

/// What the stores have been asked since Aether opened, or since their lists were last loaded.
#[derive(Default)]
struct Asked {
    searches: HashSet<String>,
    tags: HashMap<Vec<&'static str>, Places>,
    /// By name, from `same_maker`.
    makers: HashMap<String, Places>,
}

/// Games for sale, from the stores' own sites.
pub struct Shop {
    db: Database,
    gate: Arc<NetworkGate>,
    feeds: &'static [StoreFeed],
    pictures: Pictures,
    library: Library,
    open: OpenAddress,
    clock: Clock,
    /// One thing at a time, so the stores never get a burst of requests.
    turn: Mutex<Asked>,
}

impl Shop {
    pub fn new(db: Database, gate: Arc<NetworkGate>, feeds: &'static [StoreFeed], pictures: Pictures, library: Library, open: OpenAddress, clock: Clock) -> Self {
        Self { db, gate, feeds, pictures, library, open, clock, turn: Mutex::default() }
    }

    /// What was found the last time the stores were asked. Never connects.
    pub fn get(&self) -> Option<StoreData> {
        let offers = self.offers();
        // The oldest, so no price looks newer than it is.
        let checked_at = offers.iter().map(|offer| &offer.checked_at).min()?.clone();
        let mut mine: HashMap<String, Vec<StoreId>> = HashMap::new();
        for game in (self.library)() {
            let stores = mine.entry(same_name(&game.name)).or_default();
            for store in game.stores {
                if !stores.contains(&store) {
                    stores.push(store);
                }
            }
        }
        let progress = self.progress();
        let groups = group(offers);
        let viewed = self.viewed_in(&groups);
        let games = groups.into_iter().map(|(id, copies)| StoreGame {
            id,
            cover: copies.iter().find_map(|copy| copy.offer.picture.as_ref()).map(|picture| self.pictures.show(picture)),
            owned_on: mine.get(&same_name(&copies[0].offer.name)).cloned().unwrap_or_default(),
            prices: copies.iter().map(|copy| StorePrice { store: copy.store, pence: copy.offer.pence }).collect(),
            tags: tags::joined(copies.iter().map(|copy| &copy.offer.tags[..])),
            name: copies[0].offer.name.clone(),
        });
        Some(StoreData { checked_at, games: games.collect(), more: self.feeds.iter().map(|feed| feed.id).filter(|id| progress.get(id).is_some_and(|place| place.more)).collect(), viewed })
    }

    /// Loads the start of each store's list, leaving alone any store asked in the last few hours unless `force` is true.
    pub fn load(&self, force: bool) -> StoreCheck {
        self.in_turn(|asked| {
            let progress = self.progress();
            let is_fresh = |id| time::age(&self.clock, progress.get(&id).map(|place: &Place| place.checked_at.as_str())).is_some_and(|age| age < KEEP_FOR);
            let due: Vec<&StoreFeed> = self.feeds.iter().filter(|feed| force || !is_fresh(feed.id)).collect();
            if due.is_empty() {
                return Vec::new();
            }
            *asked = Asked::default();
            let mut problems = self.round(&due, Some(0));
            // The lists only have the most popular games, so the ones on the wishlist and the last ones viewed are asked about too.
            problems.extend(self.price_wishes(&due.iter().filter(|feed| feed.prices.is_some()).copied().collect::<Vec<_>>(), &self.viewed()));
            problems.dedup();
            let (offers, abouts) = (self.offers(), self.saved_abouts(None));
            let shown = abouts.iter().flat_map(|(about, _)| about.hero.iter().chain(&about.screenshots));
            let makers = self.saved_makers(None);
            let faces = makers.iter().filter_map(|maker| maker.picture.as_ref());
            self.pictures.keep_only(offers.iter().filter_map(|saved| saved.offer.picture.as_ref()).chain(shown).chain(faces));
            problems
        })
    }

    /// Loads the next page from each of these stores that has one, or from any store if none are named.
    pub fn more(&self, stores: &[StoreId]) -> StoreCheck {
        self.in_turn(|_| {
            let progress = self.progress();
            let next: Vec<&StoreFeed> =
                self.feeds.iter().filter(|feed| progress.get(&feed.id).is_some_and(|place| place.more) && (stores.is_empty() || stores.contains(&feed.id))).collect();
            self.round(&next, None)
        })
    }

    /// Adds games with this name. The same search isn't sent twice.
    pub fn search(&self, words: &str) -> StoreCheck {
        let term: String = words.trim().chars().take(LONGEST_SEARCH).collect();
        let key = same_name(&term);
        self.in_turn(|Asked { searches: searched, .. }| {
            if key.is_empty() || searched.contains(&key) {
                return Vec::new();
            }
            let wanted: Vec<&str> = key.split(' ').filter(|word| *word != "and").collect();
            let (results, problems) = self.ask_all(&self.feeds.iter().collect::<Vec<_>>(), "Searched for a game", |feed, ask| {
                let Some(search) = feed.search else { return Ok(None) };
                let mut offers = search(ask, &term)?;
                // Some stores fill a search with games that have nothing to do with it.
                offers.retain(|offer| {
                    let name = same_name(&offer.name);
                    wanted.iter().all(|word| name.contains(word))
                });
                Ok(Some(offers))
            });
            self.finish(results, problems, searched, key.clone())
        })
    }

    /// Adds the most popular games with all of these tags, from these stores, or from every store if none are named.
    /// The start of each list is only asked for once. `next` carries on from there.
    pub fn tagged(&self, tags: &[&'static Tag], stores: &[StoreId], next: bool) -> TagCheck {
        let wanted = tags::joined(tags.iter().map(|tag| std::slice::from_ref(&tag.id)));
        let tags: Vec<&Tag> = wanted.iter().filter_map(|id| tags::find(id)).collect();
        let mut more = Vec::new();
        let check = self.in_turn(|asked| {
            if tags.is_empty() {
                return Vec::new();
            }
            let places = asked.tags.entry(wanted.clone()).or_default();
            let feeds = self.feeds.iter().filter(|feed| feed.tagged.is_some() && (stores.is_empty() || stores.contains(&feed.id)));
            let problems = self.carry_on(places, feeds, next, "Looked for games by tag", |feed, ask, number| {
                let Some(mut page) = feed.tagged.map_or(Ok(None), |tagged| tagged(ask, &tags, number))? else { return Ok(None) };
                page.offers.retain(|offer| wanted.iter().all(|tag| offer.tags.contains(tag)));
                Ok(Some(page))
            });
            more = self.with_more(places);
            problems
        });
        TagCheck { check, more }
    }

    /// One more page from each of these stores that hasn't been asked yet, or that has one if `next` is true.
    fn carry_on<'a>(
        &self,
        places: &mut Places,
        feeds: impl Iterator<Item = &'a StoreFeed>,
        next: bool,
        reason: &str,
        get: impl Fn(&StoreFeed, feed::Ask, u32) -> Result<Option<Page>> + Sync,
    ) -> Vec<String> {
        let due: Vec<&StoreFeed> = feeds.filter(|feed| places.get(&feed.id).is_none_or(|(_, more)| next && *more)).collect();
        let found = Mutex::new(HashMap::new());
        let (results, problems) = self.ask_all(&due, reason, |feed, ask| {
            let number = places.get(&feed.id).map_or(0, |(next, _)| *next);
            let page = get(feed, ask, number)?;
            lock(&found).insert(feed.id, (number + 1, page.as_ref().is_some_and(|page| page.more)));
            Ok(page.map(|page| page.offers))
        });
        self.save(&results, &HashMap::new(), false);
        places.extend(std::mem::take(&mut *lock(&found)));
        problems
    }

    fn with_more(&self, places: &Places) -> Vec<StoreId> {
        self.feeds.iter().map(|feed| feed.id).filter(|id| places.get(id).is_some_and(|(_, more)| *more)).collect()
    }

    /// A developer or publisher and their games, from what is saved. Never connects.
    pub fn maker(&self, name: &str) -> StoreMaker {
        let maker = same_maker(name);
        let AboutMaker { description, picture } = self.saved_makers(Some(&maker)).pop().unwrap_or_default();
        let mut found = StoreMaker { description, picture: picture.map(|address| self.pictures.show(&address)), ..StoreMaker::default() };
        for (id, copies) in group(self.offers()) {
            if copies.iter().any(|copy| copy.offer.makers.developed_by(&maker)) {
                found.developed.push(id);
            } else if copies.iter().any(|copy| copy.offer.makers.published_by(&maker)) {
                found.published.push(id);
            }
        }
        found
    }

    /// Adds a developer's or publisher's games, and what Steam says about them. The start of each store's list is only
    /// asked for once. `next` carries on from there.
    pub fn made_by(&self, name: &str, next: bool) -> MakerCheck {
        let maker = same_maker(name);
        let mut more = Vec::new();
        let check = self.in_turn(|asked| {
            if maker.is_empty() {
                return Vec::new();
            }
            let offers = self.offers();
            let places = asked.makers.entry(maker.clone()).or_default();
            let about = Mutex::new(None);
            let feeds = self.feeds.iter().filter(|feed| feed.made_by.is_some());
            let problems = self.carry_on(places, feeds, next, "Looked for games by who made them", |feed, ask, number| {
                let Some(made_by) = feed.made_by else { return Ok(None) };
                // Each store only knows its own way of writing the name.
                let known = offers.iter().filter(|saved| saved.store == feed.id).find_map(|saved| saved.offer.makers.spelling(&maker));
                let mut made = made_by(ask, known.unwrap_or(name), number)?;
                if let Some(mut said) = made.about {
                    said.picture = said.picture.and_then(|address| address_under(&address, feed.picture_hosts));
                    *lock(&about) = Some(said);
                }
                made.page.offers.retain(|offer| offer.makers.spelling(&maker).is_some());
                Ok(Some(made.page))
            });
            if let Some(about) = lock(&about).take() {
                let value = serde_json::to_string(&about).unwrap_or_default();
                let _ = self.db.with(|db| db.execute("INSERT OR REPLACE INTO maker (name, value) VALUES (?, ?)", (&maker, value)));
            }
            more = self.with_more(places);
            problems
        });
        MakerCheck { check, more, maker: self.maker(name) }
    }

    /// Who made a game with this name and who publishes it, from what is saved. Never connects.
    pub fn makers_of(&self, name: &str) -> Makers {
        let name = same_name(name);
        self.offers().into_iter().filter(|saved| same_name(&saved.offer.name) == name).fold(Makers::default(), |known, saved| known.or(saved.offer.makers))
    }

    /// What stores said about one maker, or about all of them.
    fn saved_makers(&self, maker: Option<&str>) -> Vec<AboutMaker> {
        let rows: Result<Vec<String>> =
            self.db.with(|db| db.prepare("SELECT value FROM maker WHERE ?1 IS NULL OR name = ?1")?.query_map([maker], |row| row.get(0))?.collect());
        rows.unwrap_or_default().iter().filter_map(|value| serde_json::from_str(value).ok()).collect()
    }

    /// A store's id for a game with this name, from what is saved. Never connects.
    pub fn id_at(&self, store: StoreId, name: &str) -> Option<String> {
        let name = same_name(name);
        self.offers().into_iter().find(|saved| saved.store == store && same_name(&saved.offer.name) == name).map(|saved| saved.offer.store_id)
    }

    /// The tags the stores give a game with this name, from what is saved. Never connects.
    pub fn tags_of(&self, name: &str) -> Vec<&'static str> {
        let name = same_name(name);
        let offers = self.offers();
        tags::joined(offers.iter().filter(|saved| same_name(&saved.offer.name) == name).map(|saved| &saved.offer.tags[..]))
    }

    /// The same for many games, each with the tags already known for it. Leaves out any with no tags at all.
    pub fn add_tags(&self, games: HashMap<String, (String, Vec<&'static str>)>) -> HashMap<String, Vec<&'static str>> {
        let mut saved: HashMap<String, Vec<&'static str>> = HashMap::new();
        for SavedOffer { offer, .. } in self.offers() {
            if !offer.tags.is_empty() {
                saved.entry(same_name(&offer.name)).or_default().extend(offer.tags);
            }
        }
        let all = |name: &str, known: &[&'static str]| tags::joined([known, saved.get(&same_name(name)).map_or(&[][..], |tags| tags)]);
        games.into_iter().map(|(id, (name, known))| (id, all(&name, &known))).filter(|(_, tags)| !tags.is_empty()).collect()
    }

    /// Who made many games at once, each with what is already known about it. Leaves out any nobody is known for. Never connects.
    pub fn add_makers(&self, games: HashMap<String, (String, Makers)>) -> HashMap<String, Makers> {
        let mut saved: HashMap<String, Makers> = HashMap::new();
        for SavedOffer { offer, .. } in self.offers() {
            let known = saved.entry(same_name(&offer.name)).or_default();
            *known = std::mem::take(known).or(offer.makers);
        }
        games.into_iter().map(|(id, (name, known))| (id, known.or(saved.get(&same_name(&name)).cloned().unwrap_or_default()))).filter(|(_, makers)| *makers != Makers::default()).collect()
    }

    /// Asks each store that isn't known to sell this game, so its page can compare every price. Asked once, like a search.
    pub fn elsewhere(&self, game_id: &str) -> StoreCheck {
        self.in_turn(|Asked { searches: searched, .. }| {
            let key = format!("={game_id}");
            let games = group(self.offers());
            let Some(copies) = games.get(game_id).filter(|_| !searched.contains(&key)) else { return Vec::new() };
            let name: String = copies[0].offer.name.replace(['™', '®', '©'], "").chars().take(LONGEST_SEARCH).collect();
            let others: Vec<&StoreFeed> = self.feeds.iter().filter(|feed| !copies.iter().any(|copy| copy.store == feed.id)).collect();
            let (results, problems) = self.ask_all(&others, "Compared prices for a game", |feed, ask| {
                let Some(search) = feed.search else { return Ok(None) };
                let mut offers = search(ask, &name)?;
                offers.retain(|offer| same_name(&offer.name) == same_name(&name));
                Ok(Some(offers))
            });
            self.finish(results, problems, searched, key)
        })
    }

    /// What a store says about a game. Asks one store at a time, and stops at the first with a description.
    pub fn page(&self, game_id: &str) -> StorePage {
        let mut copies = group(self.offers()).shift_remove(game_id).unwrap_or_default();
        copies.sort_by_key(|copy| DESCRIBED_BEST_BY.iter().position(|store| *store == copy.store));
        let (mut silent, mut failed, mut spare) = (Vec::new(), Vec::new(), None);
        for copy in &copies {
            match self.about(copy.store, &copy.offer.store_id) {
                Some(about) if about.description.is_some() => return self.show(&copies, Some((copy.store, about)), None),
                Some(about) => {
                    silent.push(copy.store);
                    spare.get_or_insert((copy.store, about));
                }
                None => failed.push(copy.store),
            }
        }
        let problem = if copies.is_empty() {
            "Aether can’t find this game any more. Close this, then refresh the Store.".into()
        } else if failed.is_empty() {
            format!("{} {} give a description of this game.", listed(&silent), if silent.len() == 1 { "doesn’t" } else { "don’t" })
        } else if self.gate.online() {
            format!("{} couldn’t be reached, so there’s no description to show. Close this, then open the game again.", listed(&failed))
        } else {
            "Aether is Offline and hasn’t saved a description of this game. Close this, then switch it to Online at the top to see one.".into()
        };
        self.show(&copies, spare, Some(problem))
    }

    fn show(&self, copies: &[SavedOffer], found: Option<(StoreId, About)>, problem: Option<String>) -> StorePage {
        let (from, about) = found.unzip();
        let about = about.unwrap_or_default();
        // Some stores leave one of these out, so the others fill it in.
        let said = Makers { developers: about.developers, publishers: about.publishers };
        let makers = copies.iter().fold(said, |known, copy| known.or(copy.offer.makers.clone()));
        StorePage {
            from,
            hero: about.hero.map(|address| self.pictures.show(&address)),
            screenshots: about.screenshots.iter().map(|address| self.pictures.show(address)).collect(),
            description: about.description,
            developers: makers.developers,
            publishers: makers.publishers,
            released: about.released,
            reviews: about.reviews,
            problem,
        }
    }

    /// From the saved copy if it's recent, or if the store can't be asked. None if there is nothing.
    fn about(&self, store: StoreId, store_id: &str) -> Option<About> {
        let saved = self.saved_abouts(Some((store, store_id))).pop();
        let is_fresh = time::age(&self.clock, saved.as_ref().map(|(_, checked_at)| checked_at.as_str())).is_some_and(|age| age < KEEP_ABOUT_FOR);
        let feed = self.feeds.iter().find(|feed| feed.id == store);
        if let Some(feed) = feed.filter(|_| self.gate.online() && !is_fresh)
            && let Ok(mut about) = (feed.about)(&|address| self.ask(address, "Loaded a game’s description"), store_id)
        {
            let on_store = |address: String| address_under(&address, feed.picture_hosts);
            about.hero = about.hero.and_then(on_store);
            about.screenshots = about.screenshots.into_iter().filter_map(on_store).take(SCREENSHOTS).collect();
            let value = serde_json::to_string(&about).unwrap_or_default();
            let _ = self.db.with(|db| {
                db.execute("INSERT OR REPLACE INTO about (store, store_id, value, checked_at) VALUES (?, ?, ?, ?)", (store.id(), store_id, value, time::stamp(&self.clock)))
            });
            return Some(about);
        }
        saved.map(|(about, _)| about)
    }

    /// Saved descriptions and when each was checked: one game's, or all of them.
    fn saved_abouts(&self, game: Option<(StoreId, &str)>) -> Vec<(About, String)> {
        let read = |row: &Row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?));
        let rows: Result<Vec<_>> = self.db.with(|db| match game {
            Some((store, store_id)) => db.prepare("SELECT value, checked_at FROM about WHERE store = ? AND store_id = ?")?.query_map([store.id(), store_id], read)?.collect(),
            None => db.prepare("SELECT value, checked_at FROM about")?.query_map([], read)?.collect(),
        });
        rows.unwrap_or_default().into_iter().filter_map(|(value, checked_at)| Some((serde_json::from_str(&value).ok()?, checked_at))).collect()
    }

    fn ask(&self, address: &str, reason: &str) -> Result<Value> {
        let answer = self.gate.request(Request::new(address, reason, WAIT))?;
        if answer.ok() { answer.json() } else { Err(Error::Other("A store refused to answer.")) }
    }

    fn in_turn(&self, work: impl FnOnce(&mut Asked) -> Vec<String>) -> StoreCheck {
        let mut asked = lock(&self.turn);
        if !self.gate.online() {
            return StoreCheck { ok: false, message: String::new(), store: self.get() };
        }
        let problems = work(&mut asked);
        // Going Offline partway isn't a problem with the stores.
        let message = if self.gate.online() { problems.join(" ") } else { String::new() };
        StoreCheck { ok: problems.is_empty(), message, store: self.get() }
    }

    /// One page from each store. `page` is None to carry on from the last one.
    fn round(&self, feeds: &[&StoreFeed], page: Option<u32>) -> Vec<String> {
        let progress = self.progress();
        let pages = Mutex::new(HashMap::new());
        let (results, problems) = self.ask_all(feeds, if page.is_some() { "Checked prices" } else { "Loaded more games" }, |feed, ask| {
            let number = page.or_else(|| Some(progress.get(&feed.id)?.next)).unwrap_or(0);
            let found = (feed.browse)(ask, number)?;
            // A later page can be nothing but extras, but an empty first page means the store has changed something.
            if found.offers.is_empty() && number == 0 {
                return Err(Error::Other("Nothing Aether could read."));
            }
            lock(&pages).insert(feed.id, (number + 1, found.more));
            if let Some(found) = found.giveaways {
                self.save_giveaways(&found);
            }
            Ok(Some(found.offers))
        });
        let pages = std::mem::take(&mut *lock(&pages));
        self.save(&results, &pages, page.is_some());
        problems
    }

    /// Asks several stores the same thing at once. Also gives back anything that went wrong, in plain words.
    /// A store that has no way to answer gives None, which isn't a problem.
    fn ask_all(&self, feeds: &[&StoreFeed], reason: &str, get: impl Fn(&StoreFeed, feed::Ask) -> Result<Option<Vec<Offer>>> + Sync) -> (Found, Vec<String>) {
        let answers = each(feeds, feeds.len(), |feed| get(feed, &|address| self.ask(address, reason)));
        let (mut found, mut failed) = (Vec::new(), Vec::new());
        for (feed, answer) in feeds.iter().zip(answers) {
            match answer {
                Ok(Some(mut offers)) => {
                    for offer in &mut offers {
                        offer.picture = offer.picture.take().and_then(|address| address_under(&address, feed.picture_hosts));
                    }
                    found.push((feed.id, offers));
                }
                Ok(None) => {}
                Err(_) => failed.push(feed.id),
            }
        }
        let problems =
            if failed.is_empty() { Vec::new() } else { vec![format!("{} couldn’t be reached, so some games or prices may be missing or out of date.", listed(&failed))] };
        (found, problems)
    }

    /// Saves what a search found, and remembers it if every store answered.
    fn finish(&self, results: Found, problems: Vec<String>, searched: &mut HashSet<String>, key: String) -> Vec<String> {
        self.save(&results, &HashMap::new(), false);
        if problems.is_empty() {
            searched.insert(key);
        }
        problems
    }

    fn save(&self, results: &Found, pages: &HashMap<StoreId, (u32, bool)>, replace: bool) {
        let at = time::stamp(&self.clock);
        if replace {
            self.link_wishes();
        }
        let viewed = if replace { self.viewed() } else { Vec::new() };
        // If this fails, what was saved before still shows. The gate has already refused to connect without a database.
        let _ = self.db.in_one_go(|db| {
            if replace {
                // A game on the wishlist, or one the owner viewed lately, stays after the others, if its store can be asked for its price again.
                db.execute_batch("CREATE TEMP TABLE kept AS SELECT * FROM price WHERE 0")?;
                for (store, _) in results {
                    if self.feeds.iter().any(|feed| feed.id == *store && feed.prices.is_some()) {
                        db.execute(
                            "INSERT INTO kept SELECT * FROM price WHERE store = ? AND EXISTS (SELECT 1 FROM wish_copy WHERE wish_copy.store = price.store AND wish_copy.store_id = price.store_id) ORDER BY rowid",
                            [store.id()],
                        )?;
                        for copy in viewed.iter().flatten().filter(|copy| copy.store == *store) {
                            db.execute("INSERT INTO kept SELECT * FROM price WHERE store = ? AND store_id = ?", (store.id(), &copy.store_id))?;
                        }
                    }
                    db.execute("DELETE FROM price WHERE store = ?", [store.id()])?;
                }
            }
            // An update keeps the game's place in the list, so nothing moves while the owner is looking at it.
            let mut add = db.prepare(
                "INSERT INTO price (store, store_id, name, pence, page, picture, tags, makers, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT (store, store_id) DO UPDATE SET name = excluded.name, pence = excluded.pence, page = excluded.page, picture = excluded.picture, tags = excluded.tags, makers = excluded.makers, checked_at = excluded.checked_at",
            )?;
            for (store, offer) in mix(results) {
                let tags = serde_json::to_string(&offer.tags).unwrap_or_default();
                let makers = serde_json::to_string(&offer.makers).unwrap_or_default();
                add.execute((store.id(), &offer.store_id, &offer.name, offer.pence, &offer.page, &offer.picture, tags, makers, &at))?;
            }
            if replace {
                db.execute_batch("INSERT OR IGNORE INTO main.price SELECT * FROM temp.kept ORDER BY rowid; DROP TABLE temp.kept")?;
            }
            // `checked_at` is when the list was started, so loading more doesn't make old prices look new.
            let mut place = db.prepare(&format!(
                "INSERT INTO store_progress (store, next_page, more, checked_at) VALUES (?, ?, ?, ?)
                 ON CONFLICT (store) DO UPDATE SET next_page = excluded.next_page, more = excluded.more{}",
                if replace { ", checked_at = excluded.checked_at" } else { "" }
            ))?;
            for (store, (next, more)) in pages {
                place.execute((store.id(), next, more, &at))?;
            }
            Ok(())
        });
    }

    fn progress(&self) -> HashMap<StoreId, Place> {
        let rows: Result<Vec<_>> = self.db.with(|db| {
            db.prepare("SELECT store, next_page, more, checked_at FROM store_progress")?
                .query_map([], |row| Ok((row.get::<_, String>(0)?, Place { next: row.get(1)?, more: row.get(2)?, checked_at: row.get(3)? })))?
                .collect()
        });
        rows.unwrap_or_default().into_iter().filter_map(|(store, place)| Some((StoreId::read(&store)?, place))).collect()
    }

    fn offers(&self) -> Vec<SavedOffer> {
        let rows: Result<Vec<_>> = self.db.with(|db| {
            db.prepare("SELECT store, store_id, name, pence, page, picture, tags, makers, checked_at FROM price ORDER BY rowid")?
                .query_map([], |row| {
                    let offer = Offer {
                        store_id: row.get(1)?,
                        name: row.get(2)?,
                        pence: row.get(3)?,
                        page: row.get(4)?,
                        picture: row.get(5)?,
                        tags: known_tags(&row.get::<_, String>(6)?),
                        // Games saved by an older Aether have none.
                        makers: serde_json::from_str(&row.get::<_, String>(7)?).unwrap_or_default(),
                    };
                    Ok((row.get::<_, String>(0)?, offer, row.get(8)?))
                })?
                .collect()
        });
        rows.unwrap_or_default().into_iter().filter_map(|(store, offer, checked_at)| Some(SavedOffer { store: StoreId::read(&store)?, offer, checked_at })).collect()
    }

    pub fn pictures(&self) -> &Pictures {
        &self.pictures
    }

    /// The name of a game and the store's own page for it. Only pages that came from that store's own list.
    fn for_sale(&self, game_id: &str, store: StoreId) -> Option<(String, String)> {
        let games = group(self.offers());
        let offer = &games.get(game_id)?.iter().find(|copy| copy.store == store)?.offer;
        let page = address_on(&offer.page, self.feeds.iter().find(|feed| feed.id == store)?.page_hosts)?;
        Some((offer.name.clone(), page))
    }

    /// The page to buy a game on, for a window of the store's own. The message is what to say once it is open.
    pub fn checkout(&self, game_id: &str, store: StoreId) -> std::result::Result<(Url, ActionResult), ActionResult> {
        let (name, page) = self.for_sale(game_id, store).ok_or_else(page_gone)?;
        let store = store.name();
        if !self.gate.online() {
            return Err(ActionResult::failed(format!("Aether is Offline. Switch it to Online at the top, then open {store}’s page again.")));
        }
        let page = self
            .gate
            .allow_window(&page, &format!("Opened {store}’s store window"))
            .map_err(|_| ActionResult::failed("Aether couldn’t write this down in its activity list, so it didn’t open the page. Close Aether, open it again, then try once more."))?;
        Ok((page, ActionResult::worked(format!("Opened {name} in {store}’s own window. Sign in and pay there. Aether can’t see what you type."))))
    }

    /// Opens the store's own page in the owner's browser instead.
    pub fn buy_in_browser(&self, game_id: &str, store: StoreId) -> ActionResult {
        let Some((name, page)) = self.for_sale(game_id, store) else { return page_gone() };
        match (self.open)(&page) {
            Ok(()) => ActionResult::worked(format!("Opened {name} on {} in your browser.", store.name())),
            Err(_) => ActionResult::failed(format!("The page for {name} didn’t open. Try again.")),
        }
    }
}

fn page_gone() -> ActionResult {
    ActionResult::failed("Aether can’t find that page any more. Refresh the Store, then try again.")
}

/// Saved tags, leaving out any this version doesn't know.
fn known_tags(saved: &str) -> Vec<&'static str> {
    let ids: Vec<String> = serde_json::from_str(saved).unwrap_or_default();
    ids.iter().filter_map(|id| Some(tags::find(id)?.id)).collect()
}

/// "Steam, GOG and Xbox".
fn listed(stores: &[StoreId]) -> String {
    let names: Vec<&str> = stores.iter().map(|store| store.name()).collect();
    match names.split_last() {
        Some((last, others)) if !others.is_empty() => format!("{} and {last}", others.join(", ")),
        _ => names.concat(),
    }
}

/// Every store's games in one list, spread evenly, with each store's own order kept.
fn mix(results: &Found) -> Vec<(StoreId, &Offer)> {
    let mut all: Vec<(f64, StoreId, &Offer)> =
        results.iter().flat_map(|(store, offers)| offers.iter().enumerate().map(|(i, offer)| ((i as f64 + 0.5) / offers.len() as f64, *store, offer))).collect();
    all.sort_by(|a, b| a.0.total_cmp(&b.0));
    all.into_iter().map(|(_, store, offer)| (store, offer)).collect()
}

/// Each game once, with every store that sells it. Two games with one name at the same store stay apart.
fn group(offers: Vec<SavedOffer>) -> IndexMap<String, Vec<SavedOffer>> {
    let mut games: IndexMap<String, Vec<SavedOffer>> = IndexMap::new();
    for saved in offers {
        let own = format!("{}-{}", saved.store.id(), saved.offer.store_id);
        let name = Some(same_name(&saved.offer.name).replace(' ', "-")).filter(|name| !name.is_empty()).unwrap_or_else(|| own.clone());
        match games.get_mut(&name) {
            None => {
                games.insert(name, vec![saved]);
            }
            Some(copies) if copies.iter().any(|copy| copy.store == saved.store) => {
                games.insert(own, vec![saved]);
            }
            Some(copies) => copies.push(saved),
        }
    }
    games
}
