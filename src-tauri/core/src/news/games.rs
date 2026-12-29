use std::cmp::Reverse;
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::database::Database;
use crate::net::{NetworkGate, Request};
use crate::shared::{ActionResult, GameKind, GameNews, GamePost, LibraryGame};
use crate::shop::OpenAddress;
use crate::shop::feed::address_under;
use crate::shop::pictures::Pictures;
use crate::stores::steam::posts::{self, PICTURE_HOSTS, Post};
use crate::time::{self, Clock, DAY, HOUR, MINUTE};
use crate::turns::{Shared, each, lock};

const WAIT: Duration = Duration::from_secs(20);
const AT_ONCE: usize = 4;
/// How long Steam's answer about a game is used before asking again.
pub const KEEP_FOR: i64 = 6 * HOUR;
/// How long to leave Steam alone after it doesn't answer.
pub const PAUSE: i64 = 10 * MINUTE;
/// A post older than this isn't news.
pub const TOO_OLD: i64 = 90 * DAY;
/// Steam has to be asked about each game on its own, so only this many are.
pub const MOST_GAMES: usize = 20;
/// So that one busy game doesn't fill the row.
pub const MOST_EACH: usize = 3;
pub const MOST_POSTS: usize = 20;

type Library = Box<dyn Fn() -> Vec<LibraryGame> + Send + Sync>;
/// Steam's id for a game with this name, if it's known without asking.
type OnSteam = Box<dyn Fn(&str) -> Option<String> + Send + Sync>;

/// What the makers of the owner's games have posted on Steam. It covers games from other stores too, if Aether already
/// knows that Steam sells them.
pub struct GamesNews {
    db: Database,
    gate: Arc<NetworkGate>,
    pictures: Pictures,
    library: Library,
    on_steam: OnSteam,
    open: OpenAddress,
    clock: Clock,
    loading: Shared<GameNews>,
    /// When Steam can be asked again, after a time it didn't answer.
    paused: Mutex<Option<i64>>,
}

impl GamesNews {
    pub fn new(db: Database, gate: Arc<NetworkGate>, pictures: Pictures, library: Library, on_steam: OnSteam, open: OpenAddress, clock: Clock) -> Self {
        Self { db, gate, pictures, library, on_steam, open, clock, loading: Shared::default(), paused: Mutex::default() }
    }

    /// The games to have news about, with Steam's id for each: installed ones first, then by when they were last played.
    fn games(&self) -> Vec<(String, u32)> {
        let mut games: Vec<LibraryGame> = (self.library)().into_iter().filter(|game| game.kind == GameKind::Game).collect();
        games.sort_by_key(|game| Reverse((game.installed, game.last_played.clone())));
        let mut known = HashSet::new();
        let with_id = games.into_iter().filter_map(|game| {
            let id = game.id.strip_prefix("steam:").map(str::to_owned).or_else(|| (self.on_steam)(&game.name))?.parse().ok()?;
            known.insert(id).then_some((game.id, id))
        });
        with_id.take(MOST_GAMES).collect()
    }

    /// What Steam said last time. Never connects.
    pub fn get(&self) -> GameNews {
        self.show(&self.games())
    }

    fn show(&self, games: &[(String, u32)]) -> GameNews {
        let mut found: Vec<(&str, Post)> = Vec::new();
        let mut checked_at: Option<String> = None;
        for (game_id, steam_id) in games {
            let Some((mut saved, at)) = self.saved(*steam_id) else { continue };
            checked_at = Some(checked_at.map_or(at.clone(), |oldest| oldest.min(at)));
            saved.retain(|post| self.is_news(post));
            saved.sort_by(|a, b| b.at.cmp(&a.at));
            found.extend(saved.into_iter().take(MOST_EACH).map(|post| (game_id.as_str(), post)));
        }
        found.sort_by(|(_, a), (_, b)| b.at.cmp(&a.at));
        // The same post can be about more than one game.
        let mut shown = HashSet::new();
        found.retain(|(_, post)| shown.insert(post.id.clone()));
        let posts = found.into_iter().take(MOST_POSTS).map(|(game_id, post)| GamePost {
            game_id: game_id.to_owned(),
            picture: post.picture.map(|picture| self.pictures.show(&picture)),
            id: post.id,
            title: post.title,
            summary: post.summary,
            kind: post.kind,
            video: post.video,
            at: post.at,
        });
        GameNews { checked_at, posts: posts.collect(), failed: lock(&self.paused).is_some() }
    }

    fn is_news(&self, post: &Post) -> bool {
        let over = post.ends.as_deref().and_then(time::parse).is_some_and(|ends| ends <= (self.clock)());
        !over && time::age(&self.clock, Some(&post.at)).is_some_and(|age| age < TOO_OLD)
    }

    /// Asks Steam about each game, leaving alone any asked about in the last few hours unless `force` is true.
    pub fn load(&self, force: bool) -> GameNews {
        self.loading.run(|| {
            let games = self.games();
            let waiting = lock(&self.paused).is_some_and(|until| (self.clock)() < until);
            if self.gate.online() && !waiting {
                self.ask(&games, force);
            }
            self.show(&games)
        })
    }

    fn ask(&self, games: &[(String, u32)], force: bool) {
        let is_due = |id: &u32| force || self.saved(*id).and_then(|(_, at)| time::age(&self.clock, Some(&at))).is_none_or(|age| age >= KEEP_FOR);
        let due: Vec<u32> = games.iter().map(|(_, id)| *id).filter(is_due).collect();
        if due.is_empty() {
            return;
        }
        *lock(&self.paused) = None;
        // Once Steam doesn't answer about one game, the rest are left for later.
        let stopped = AtomicBool::new(false);
        each(&due, AT_ONCE, |id| {
            if stopped.load(Ordering::SeqCst) || !self.gate.online() {
                return;
            }
            let answer = self.gate.request(Request::new(&posts::address(*id), "Checked news about your games", WAIT));
            let found = match &answer {
                Ok(answer) if answer.ok() => answer.json().and_then(|answer| posts::read(&answer)).ok(),
                // Steam says this about a game it has no news page for.
                Ok(answer) if matches!(answer.status, 400 | 404) => Some(Vec::new()),
                _ => None,
            };
            if let Some(found) = found {
                self.save(*id, found);
            } else if self.gate.online() {
                // Going Offline partway isn't a problem with Steam.
                stopped.store(true, Ordering::SeqCst);
                let soonest = (self.clock)() + PAUSE;
                let mut paused = lock(&self.paused);
                *paused = (*paused).max(Some(answer.ok().and_then(|answer| answer.wait_until).map_or(soonest, |until| until.max(soonest))));
            }
        });
        self.tidy(games);
    }

    fn save(&self, steam_id: u32, mut found: Vec<Post>) {
        for post in &mut found {
            post.picture = post.picture.take().and_then(|picture| address_under(&picture, PICTURE_HOSTS));
        }
        let value = serde_json::to_string(&found).unwrap_or_default();
        let _ = self.db.with(|db| db.execute("INSERT OR REPLACE INTO game_news (steam_id, value, checked_at) VALUES (?, ?, ?)", (steam_id.to_string(), value, time::stamp(&self.clock))));
    }

    /// Forgets games that there is no longer news about, and pictures that aren't shown.
    fn tidy(&self, games: &[(String, u32)]) {
        let ids = self.db.with(|db| db.prepare("SELECT steam_id FROM game_news")?.query_map([], |row| row.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>());
        for id in ids.unwrap_or_default() {
            if !games.iter().any(|(_, known)| known.to_string() == id) {
                let _ = self.db.with(|db| db.execute("DELETE FROM game_news WHERE steam_id = ?", [id]));
            }
        }
        let kept: Vec<Post> = games.iter().filter_map(|(_, id)| self.saved(*id)).flat_map(|(posts, _)| posts).collect();
        self.pictures.keep_only(kept.iter().filter_map(|post| post.picture.as_ref()));
    }

    /// The last answer about a game, and when it was given.
    fn saved(&self, steam_id: u32) -> Option<(Vec<Post>, String)> {
        let read = |row: &rusqlite::Row| Ok((row.get::<_, String>(0)?, row.get(1)?));
        let (value, checked_at) = self.db.with(|db| db.query_row("SELECT value, checked_at FROM game_news WHERE steam_id = ?", [steam_id.to_string()], read)).ok()?;
        Some((serde_json::from_str(&value).ok()?, checked_at))
    }

    pub fn pictures(&self) -> &Pictures {
        &self.pictures
    }

    /// Opens a post on Steam's site in the owner's browser. Only one that Steam listed.
    pub fn open(&self, post_id: &str) -> ActionResult {
        let page = self.games().into_iter().find_map(|(_, id)| self.saved(id)?.0.into_iter().find(|post| post.id == post_id).map(|post| (posts::page(id, &post.id), post.title)));
        let Some((page, title)) = page else { return ActionResult::failed("Aether can’t find that post any more. Press Refresh, then try again.") };
        match (self.open)(&page) {
            Ok(()) => ActionResult::worked(format!("Opened “{title}” in your browser.")),
            Err(_) => ActionResult::failed(format!("“{title}” didn’t open. Try again.")),
        }
    }
}
