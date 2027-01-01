//! Every store works through `StoreAdapter`, so one failing never breaks the others.

pub mod epic;
pub mod files;
pub mod gog;
pub mod own;
pub mod registry;
pub mod riot;
pub mod steam;
pub mod xbox;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use crate::makers::Makers;
use crate::Result;
use crate::database::Database;
use crate::library::Adapters;
use crate::net::Answer;
use crate::news::feed::SaleFeed;
use crate::programs::StoreWindow;
use crate::shared::{Achievement, DownloadStatus, GameDetails, GameKind, OwnFile, Speed, StoreId};
use crate::shop::feed::StoreFeed;

/// Where games for sale come from.
pub static FEEDS: [StoreFeed; 4] = [steam::shop::FEED, epic::shop::FEED, gog::shop::FEED, xbox::shop::FEED];
/// Where news of sales comes from.
pub static NEWS: [SaleFeed; 4] = [steam::news::NEWS, epic::news::NEWS, gog::news::NEWS, xbox::news::NEWS];

/// Every store on this PC, then the files the owner added. The database is for what has to be remembered about the stores
/// after Aether closes.
pub fn on_this_pc(db: Database, own: Arc<own::OwnFiles>) -> Adapters {
    Arc::new(vec![
        Arc::new(steam::SteamAdapter::on_this_pc(db)),
        Arc::new(epic::EpicAdapter::new(epic::EpicFolders::on_this_pc())),
        Arc::new(gog::GogAdapter::on_this_pc()),
        Arc::new(xbox::XboxAdapter::on_this_pc()),
        Arc::new(riot::RiotAdapter::on_this_pc()),
        own,
    ])
}

/// A game a store's own records say is on this PC, or that the owner has.
#[derive(Debug, Clone, PartialEq)]
pub struct FoundGame {
    /// The store's id for the game.
    pub store_id: String,
    pub name: String,
    pub kind: GameKind,
    /// Where it is on this PC. None if it isn't installed.
    pub folder: Option<PathBuf>,
    pub size_bytes: Option<u64>,
    /// The store's own totals, or None if it has no record.
    pub minutes_played: Option<u64>,
    pub minutes_two_weeks: Option<u64>,
    /// ISO date and time, or None if the store has no record of it.
    pub last_played: Option<String>,
    /// Pictures already on this PC.
    pub cover_file: Option<PathBuf>,
    pub hero_file: Option<PathBuf>,
    /// Empty if the store hasn't saved them, or if they come with `details` instead.
    pub makers: Makers,
    /// Only for a file the owner added.
    pub own: Option<OwnFile>,
}

impl FoundGame {
    pub fn new(store_id: impl Into<String>, name: impl Into<String>, kind: GameKind) -> Self {
        Self {
            store_id: store_id.into(),
            name: name.into(),
            kind,
            folder: None,
            size_bytes: None,
            minutes_played: None,
            minutes_two_weeks: None,
            last_played: None,
            cover_file: None,
            hero_file: None,
            makers: Makers::default(),
            own: None,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct StoreScan {
    /// False when the store isn't on this PC.
    pub found: bool,
    pub games: Vec<FoundGame>,
    /// Games the owner has that aren't on this PC, for stores that keep a list of them here.
    pub owned: Vec<FoundGame>,
    /// Whether `games` and `owned` are everything the owner has from this store.
    pub whole: bool,
    /// Anything that had to be skipped, in plain words.
    pub problems: Vec<String>,
}

/// A download a store's own records describe.
#[derive(Debug, Clone, PartialEq)]
pub struct FoundDownload {
    pub store_id: String,
    pub name: String,
    pub status: DownloadStatus,
    pub update: bool,
    pub total_bytes: Option<u64>,
    pub done_bytes: Option<u64>,
    pub estimated: bool,
    pub speed: Option<Speed>,
    pub cover_file: Option<PathBuf>,
}

/// A download a store's own records say has finished.
#[derive(Debug, Clone, PartialEq)]
pub struct FoundFinished {
    pub store_id: String,
    pub name: String,
    pub update: bool,
    pub total_bytes: Option<u64>,
    /// Milliseconds since 1970.
    pub at: i64,
    pub cover_file: Option<PathBuf>,
}

/// A game a store says the owner has, whether or not it's installed.
#[derive(Debug, Clone, PartialEq)]
pub struct OwnedGame {
    pub store_id: String,
    pub name: String,
    pub minutes_played: Option<u64>,
    pub minutes_two_weeks: Option<u64>,
    pub last_played: Option<String>,
}

/// An account that has used a store on this PC.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Person {
    pub account_id: String,
    /// The name it shows other people, never the one used to sign in.
    pub name: Option<String>,
    /// A picture already on this PC.
    pub picture_file: Option<PathBuf>,
}

/// How long one account has played a game.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Times {
    pub minutes: Option<u64>,
    pub minutes_two_weeks: Option<u64>,
    pub last_played: Option<String>,
}

/// A store's file of what one account has unlocked in one game.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct AchievementRecord {
    pub file: PathBuf,
    pub store_id: String,
    /// When the store last wrote it, in milliseconds since 1970.
    pub changed: i64,
}

/// A program to start, without a shell.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Program {
    pub file: PathBuf,
    pub options: Vec<String>,
    /// The folder to start it in, or None for no particular one.
    pub folder: Option<PathBuf>,
}

/// What has a store remove a game. Aether never removes one itself.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Uninstaller {
    /// Opens the store's app, or Windows' own page for an app.
    Address(String),
    Program(Program),
}

/// Asks one address through the network gate, with these headers.
pub type AccountAsk<'a> = &'a dyn Fn(&str, Vec<(&'static str, String)>) -> Result<Answer>;

/// Reading what the owner has, for stores that officially allow it with the owner's own key.
pub trait AccountSource {
    /// The store's own page for making a key.
    fn key_page(&self) -> &'static str;
    /// Checks and tidies what the owner pasted. Gives an `Error::Account` if it can't be a key.
    fn read_key(&self, pasted: &str) -> Result<String>;
    /// Every account that has used the store on this PC, from the store's files.
    fn people(&self) -> Vec<Person>;
    /// What this PC has recorded for one account, by the store's id for each game. Empty if it can't be read.
    fn times(&self, account_id: &str) -> HashMap<String, Times>;
    /// Which account the store is using on this PC, from the store's files. Gives an `Error::Account` if there isn't one.
    fn find_account_id(&self) -> Result<String>;
    fn owned_games(&self, ask: AccountAsk, key: &str, account_id: &str) -> Result<Vec<OwnedGame>>;
}

/// None from a method means the store has no way to do that.
pub trait StoreAdapter: Send + Sync {
    fn id(&self) -> StoreId;

    /// Reads the store's files. Never changes them and never goes online.
    fn scan(&self) -> Result<StoreScan>;

    /// The address that asks the store's app to start a game. The id must come from a scan. Every store has this or `program`.
    fn launch_address(&self, _store_id: &str) -> Option<Result<String>> {
        None
    }

    /// What starts a game without the store's app. The id must come from a scan.
    fn program(&self, _store_id: &str) -> Option<Result<Program>> {
        None
    }

    /// The address that asks the store's app to install a game.
    fn install_address(&self, _store_id: &str) -> Option<Result<String>> {
        None
    }

    /// What asks the store's app to install a game while staying in the background, if the store has a way to.
    /// `install_address` is for when this is None or doesn't start.
    fn install_program(&self, _store_id: &str) -> Option<Program> {
        None
    }

    /// What asks the store to remove an installed game. None if the store has no way to ask, or hasn't got this game here. The
    /// id must come from a scan.
    fn uninstaller(&self, _store_id: &str) -> Option<Uninstaller> {
        None
    }

    /// The store app's main window, for stores that open it during an install.
    fn main_window(&self) -> Option<StoreWindow> {
        None
    }

    /// More about one game, for stores that keep it on this PC. Same rules as `scan`. In these, an achievement's
    /// `picture` is the store's own name for it, to give to `achievement_picture`. The achievements are the ones
    /// `account_id` has, or whoever is using the store if that is None.
    fn details(&self, _store_id: &str, _account_id: Option<&str>) -> Option<Result<GameDetails>> {
        None
    }

    /// The tags the store has saved on this PC for each of these games, as ids from `shop/tags.rs`. Leaves out any it says
    /// nothing about. Same rules as `scan`.
    fn tags(&self, _store_ids: &[&str]) -> HashMap<String, Vec<&'static str>> {
        HashMap::new()
    }

    /// Who made each of these games, for stores that save it on this PC but don't give it with a scan. Leaves out any it says
    /// nothing about. Same rules as `scan`.
    fn makers(&self, _store_ids: &[&str]) -> HashMap<String, Makers> {
        HashMap::new()
    }

    /// Where the store keeps an achievement's picture. The file may not be there.
    fn achievement_picture(&self, _store_id: &str, _picture: &str) -> Option<PathBuf> {
        None
    }

    /// Every record of unlocked achievements, for stores that keep them on this PC. Looked at every second, so it must
    /// be quick. Same rules as `scan`.
    fn achievement_records(&self) -> Vec<AchievementRecord> {
        Vec::new()
    }

    /// The achievements one of those records says are unlocked, with a `picture` as `details` gives it.
    fn unlocked(&self, _record: &AchievementRecord) -> Result<Vec<Achievement>> {
        Ok(Vec::new())
    }

    /// What the store is downloading, if it keeps a record Aether can read. Same rules as `scan`.
    fn downloads(&self) -> Vec<FoundDownload> {
        Vec::new()
    }

    /// What the store has finished downloading since a time, even while Aether was closed. Same rules as `scan`.
    fn finished_downloads(&self, _since: i64) -> Vec<FoundFinished> {
        Vec::new()
    }

    /// The store's id for each installed game that has an update it hasn't put in yet, if it keeps a record of that. It can only
    /// know of one from when its app last looked. Same rules as `scan`.
    fn waiting_updates(&self) -> Vec<String> {
        Vec::new()
    }

    /// The address that opens the store app's own downloads page, or the app if it has no address for that page.
    fn downloads_address(&self) -> Option<&'static str> {
        None
    }

    /// Only for stores Aether can connect to.
    fn account(&self) -> Option<&dyn AccountSource> {
        None
    }

    /// Adds what this PC already knows, such as pictures, to games that aren't installed. Leaves out anything that
    /// isn't a game or app. Never goes online.
    fn describe_owned(&self, _games: &[OwnedGame]) -> Vec<FoundGame> {
        Vec::new()
    }
}
