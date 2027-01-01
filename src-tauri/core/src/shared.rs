//! What the interface is given. These match `src/shared/home.ts`.

use serde::{Deserialize, Serialize};

use crate::themes::ThemeChoice;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StoreId {
    Steam,
    Epic,
    Gog,
    Xbox,
    Riot,
    /// Not a store: files the owner added themselves.
    Own,
}

impl StoreId {
    /// Every real store, in the usual order.
    pub const ALL: [Self; 5] = [Self::Steam, Self::Epic, Self::Gog, Self::Xbox, Self::Riot];

    pub fn id(self) -> &'static str {
        match self {
            Self::Steam => "steam",
            Self::Epic => "epic",
            Self::Gog => "gog",
            Self::Xbox => "xbox",
            Self::Riot => "riot",
            Self::Own => "own",
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Steam => "Steam",
            Self::Epic => "Epic",
            Self::Gog => "GOG",
            Self::Xbox => "Xbox",
            Self::Riot => "Riot",
            Self::Own => "Added by you",
        }
    }

    pub fn read(id: &str) -> Option<Self> {
        Self::ALL.into_iter().chain([Self::Own]).find(|store| store.id() == id)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GameKind {
    Game,
    App,
}

impl GameKind {
    pub fn word(self) -> &'static str {
        match self {
            Self::Game => "game",
            Self::App => "app",
        }
    }
}

/// One account's part of a game's times.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayedBy {
    pub id: String,
    pub minutes_played: Option<u64>,
    pub minutes_two_weeks: Option<u64>,
    pub last_played: Option<String>,
}

/// One time a game was played, from opening it to closing it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Session {
    pub ended: String,
    pub minutes: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryGame {
    pub id: String,
    pub name: String,
    pub kind: GameKind,
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub stores: Vec<StoreId>,
    pub installed: bool,
    pub installed_from: Vec<StoreId>,
    /// The ids of the connected accounts that have it.
    pub owners: Vec<String>,
    /// How long each of them has played it, if there is more than one.
    pub played_by: Vec<PlayedBy>,
    pub size_bytes: Option<u64>,
    /// Each store's own total, or what Aether has timed for a store that gives none. Never both for one copy.
    pub minutes_played: Option<u64>,
    /// The part of `minutes_played` that only Aether timed.
    pub minutes_timed: u64,
    /// The stores that give no total for it.
    pub timed_stores: Vec<StoreId>,
    pub minutes_two_weeks: Option<u64>,
    /// Always empty for now: Aether's own timing misses anything played while it was closed.
    pub minutes_this_week: Option<u64>,
    pub last_played: Option<String>,
    /// The last time it was played. None if Aether didn't time all of it.
    pub last_session: Option<Session>,
    /// Whether the owner joined it from more than one card.
    pub joined: bool,
    /// The stores it's installed from that Aether can ask to remove it.
    pub uninstall_from: Vec<StoreId>,
    /// When Aether first noticed the owner had it. None if that was before Aether began to look.
    pub added: Option<String>,
    /// The file the owner added for it, if they did.
    pub own: Option<OwnFile>,
}

/// A file the owner added as a game or app, with what they chose for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OwnFile {
    pub file: String,
    pub name: String,
    pub kind: GameKind,
    /// As the owner typed them. Empty if there are none.
    pub options: String,
    pub cover: Option<String>,
    /// Whether the file has gone, or its drive isn't connected.
    pub missing: bool,
}

/// A file the owner has just picked, before it's added.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedFile {
    /// Which pick this was, so that an older one can't be added by mistake.
    pub pick: u64,
    pub file: String,
    /// A name to start from.
    pub name: String,
    /// Whether it looks like something that installs a game, instead of the game.
    pub installer: bool,
    /// The game in the library that this file already is.
    pub already: Option<String>,
    /// The name of a store's game whose folder it's in.
    pub inside: Option<String>,
}

/// What came of picking or dropping a file. Both are None if the owner cancelled.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct PickResult {
    pub picked: Option<PickedFile>,
    pub problem: Option<String>,
}

/// What the page hears while the owner drags a file over Aether.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "step", rename_all = "lowercase")]
pub enum FileDrag {
    Over,
    Left,
    Dropped { result: PickResult },
}

/// A page the owner can open from outside Aether's window: its icon on the taskbar, or the one in the tray.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AskedPage {
    Home,
    Library,
    Store,
}

/// What the owner chose for a file they are adding or editing.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct OwnChoice {
    pub name: String,
    pub kind: GameKind,
    pub options: String,
    pub cover: OwnCover,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum OwnCover {
    /// As it was.
    Keep,
    /// Its name on a plain cover.
    Plain,
    /// `picture` is base64 of a WebP file, which the page made.
    New { picture: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Progress {
    pub done: f64,
    pub total: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Achievement {
    pub id: String,
    pub name: String,
    pub description: String,
    pub hidden: bool,
    pub unlocked: bool,
    pub unlocked_at: Option<String>,
    pub progress: Option<Progress>,
    pub rarity: Option<f64>,
    pub picture: Option<String>,
}

/// How big a game would be on this PC, from the store's own record.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallSize {
    pub bytes: u64,
    /// Smaller, because stores compress what they send. None if the store hasn't said.
    pub download_bytes: Option<u64>,
}

/// What a store has saved about one game, for its own page.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDetails {
    pub about: Option<String>,
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
    /// Empty if the game has none. None if they aren't known.
    pub achievements: Option<Vec<Achievement>>,
    /// The id of the connected account they belong to. None if it isn't known, or they are from every account together.
    pub achievements_of: Option<String>,
    /// None if the store hasn't saved it on this PC.
    pub install_size: Option<InstallSize>,
    /// Ids from `shop/tags.rs`.
    pub tags: Vec<&'static str>,
    pub problem: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StorePrice {
    pub store: StoreId,
    pub pence: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreGame {
    pub id: String,
    pub name: String,
    pub cover: Option<String>,
    pub owned_on: Vec<StoreId>,
    pub prices: Vec<StorePrice>,
    /// Ids from `shop/tags.rs`, from every store that sells it.
    pub tags: Vec<&'static str>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Reviews {
    pub percent: f64,
    pub count: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StorePage {
    pub from: Option<StoreId>,
    pub description: Option<String>,
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
    pub released: Option<String>,
    pub reviews: Option<Reviews>,
    pub hero: Option<String>,
    pub screenshots: Vec<String>,
    pub problem: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryScan {
    pub games: Vec<LibraryGame>,
    pub stores_checked: Vec<StoreId>,
    pub stores_found: Vec<StoreId>,
    pub problems: Vec<String>,
    pub stores_hidden: Vec<StoreId>,
    /// Stores whose own list on this PC says everything the owner has.
    pub stores_whole: Vec<StoreId>,
    pub scanned_at: String,
}

/// When to say that a game on the wishlist costs less.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum WishAlert {
    /// Each time its lowest price goes down.
    Drop,
    /// When it costs this much or less.
    Price { pence: u32 },
    Off,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WishPrice {
    pub store: StoreId,
    pub pence: u32,
    /// The usual price, if the store says that this is less.
    pub was: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wish {
    pub id: i64,
    pub name: String,
    /// Its id in `StoreData`, or None if no store is known to sell it now.
    pub game: Option<String>,
    pub cover: Option<String>,
    /// The cheapest first.
    pub prices: Vec<WishPrice>,
    pub owned_on: Vec<StoreId>,
    pub alert: WishAlert,
    /// The lowest price when it was added.
    pub added_pence: Option<u32>,
    /// Whether it got cheaper since the owner last looked at the wishlist.
    pub is_new: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wishlist {
    /// The last one added first.
    pub games: Vec<Wish>,
    /// When the oldest price here was checked.
    pub checked_at: Option<String>,
    /// Whether an alert also shows a pop-up.
    pub popups: bool,
    /// What Epic is giving away now, on the wishlist or not.
    pub free: Vec<FreeGame>,
    /// Whether each new one also shows a pop-up.
    pub free_popups: bool,
}

/// A game that is free to keep, for whoever gets it in time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeGame {
    /// Its id in `StoreData`.
    pub game: String,
    pub name: String,
    pub cover: Option<String>,
    pub ends: String,
    pub owned_on: Vec<StoreId>,
    /// Whether it became free since the owner last looked at the wishlist.
    pub is_new: bool,
}

/// What happened after changing the wishlist or checking its prices, and how it is now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WishChange {
    pub ok: bool,
    /// Empty when there is nothing to say.
    pub message: String,
    pub wishlist: Wishlist,
}

/// The owner's favourites, collections, hidden games and pinned ones, with the ids of the games in each.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Shelves {
    pub favourites: Vec<String>,
    /// In the order they were made.
    pub collections: Vec<Collection>,
    /// Games the owner doesn't want to see. They stay in their collections, so that they come back to them.
    pub hidden: Vec<String>,
    /// Games at the top of Home, in the order they were pinned.
    pub pinned: Vec<String>,
    /// What the owner wants to play next, the first one first.
    pub next: Vec<String>,
    /// Their favourite games of all time, the best first.
    pub top: Vec<String>,
}

/// What the owner thinks of a game.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Review {
    pub id: i64,
    /// The game's id in the library. None are left once it's gone, and there are two if its cards were separated.
    pub games: Vec<String>,
    /// What the game was called when this was last changed.
    pub name: String,
    /// From 1 to 10.
    pub rating: Option<u8>,
    /// Empty if there is only a rating.
    pub words: String,
    pub written: String,
    pub changed: String,
}

/// What happened after changing a review, and how they all are now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ReviewChange {
    pub ok: bool,
    /// Empty when there is nothing to say.
    pub message: String,
    /// The last one changed first. None if they can't be read.
    pub reviews: Option<Vec<Review>>,
    /// The one that this deleted, for putting it back.
    pub deleted: Option<i64>,
}

/// The lists that the owner puts in order.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OrderedList {
    Next,
    Top,
}

/// How Guess the game is going today. The page chooses the game and decides what is right.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Guessing {
    /// Such as "2027-01-01", by this PC's clock.
    pub day: String,
    pub game: String,
    /// The ids of the games guessed so far.
    pub guesses: Vec<String>,
    pub state: GuessState,
    /// How many days in a row it has been solved, up to the last one played.
    pub streak: u32,
    pub best: u32,
    /// The last day it was solved.
    pub solved: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GuessState {
    Playing,
    Solved,
    Missed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Collection {
    pub id: i64,
    pub name: String,
    /// Always empty for a smart one, because the page works out which games fit.
    pub games: Vec<String>,
    /// Only there for a smart one.
    pub rules: Option<CollectionRules>,
    /// None until the owner chooses one.
    pub colour: Option<MarkColour>,
    pub icon: Option<MarkIcon>,
}

/// A colour for a collection. What each looks like is up to the theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MarkColour {
    Red,
    Orange,
    Yellow,
    Green,
    Teal,
    Blue,
    Purple,
    Pink,
}

/// A small picture for a collection.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MarkIcon {
    Heart,
    Flag,
    Trophy,
    People,
    Sword,
    Puzzle,
    Car,
    Moon,
    Clock,
    Leaf,
}

/// What a game has to be to go in a smart collection. It has to fit them all, and with none nothing goes in.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CollectionRules {
    pub installed: Option<bool>,
    pub played: Option<PlayedRule>,
    /// From any of these.
    pub stores: Vec<StoreId>,
    /// With all of these.
    pub tags: Vec<String>,
}

/// How much a game has been played.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlayedRule {
    Never,
    /// Under 2 hours.
    Little,
    /// Not in the last 3 months.
    Ago,
}

/// What happened after joining or separating cards, or changing a file the owner added, and the library now.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct LibraryChange {
    pub ok: bool,
    /// Empty when it worked.
    pub message: String,
    pub library: LibraryScan,
    /// The id of the game that was changed, which can be a new one.
    pub game: Option<String>,
}

/// What happened after changing them, and how they are now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ShelfChange {
    pub ok: bool,
    /// Empty when it worked.
    pub message: String,
    pub shelves: Shelves,
    /// The collection that was made or changed.
    pub collection: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreData {
    pub checked_at: String,
    pub games: Vec<StoreGame>,
    pub more: Vec<StoreId>,
    /// The ids of the last games the owner looked at, newest first.
    pub viewed: Vec<String>,
}

/// A developer or publisher, with the ids of their games in `StoreData`.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct StoreMaker {
    /// What Steam says about them, or None if it says nothing.
    pub description: Option<String>,
    pub picture: Option<String>,
    pub developed: Vec<String>,
    /// Leaves out any they also developed.
    pub published: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ActivityEntry {
    pub id: i64,
    pub at: String,
    pub reason: String,
    pub address: String,
    pub failed: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AetherSettings {
    pub theme: ThemeChoice,
    pub seasonal: bool,
    pub game_colours: bool,
    pub zoom: u32,
    pub online: bool,
    pub activity: Vec<ActivityEntry>,
    pub accounts: Vec<StoreAccount>,
    pub show_accounts: bool,
    pub stay_in_tray: bool,
    pub menu_sounds: bool,
    pub popups: PopupChoice,
    pub sound: SoundChoice,
    pub overlay: OverlayState,
    pub layout: Layout,
    /// The last version whose news the owner has seen. None if Aether is new on this PC.
    pub showcased: Option<String>,
    /// What Nimbus has on and has in his room, by id.
    pub wearing: Vec<&'static str>,
}

/// How the owner has arranged Home, the Library and their profile.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Layout {
    pub home: HomeLayout,
    pub library: LibraryLayout,
    pub profile: ProfileLayout,
}

impl Layout {
    pub fn complete(mut self) -> Self {
        self.home.rows = each_once(self.home.rows, HomeLayout::default().rows);
        self.profile.rows = each_once(self.profile.rows, ProfileLayout::default().rows);
        self
    }
}

/// Each row exactly once. One that isn't mentioned, such as one added in an update, goes in its usual place.
fn each_once<Row: PartialEq>(saved: Vec<RowChoice<Row>>, usual: Vec<RowChoice<Row>>) -> Vec<RowChoice<Row>> {
    let mut rows: Vec<RowChoice<Row>> = Vec::new();
    for choice in saved {
        if !rows.iter().any(|known| known.row == choice.row) {
            rows.push(choice);
        }
    }
    for (place, choice) in usual.into_iter().enumerate() {
        if !rows.iter().any(|known| known.row == choice.row) {
            rows.insert(place.min(rows.len()), choice);
        }
    }
    rows
}

/// Whether a page shows one of its rows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct RowChoice<Row> {
    pub row: Row,
    pub show: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HomeRow {
    Pinned,
    Last,
    Stores,
    Library,
    New,
    Favourites,
    News,
    Most,
    Unplayed,
    Apps,
    Next,
    Games,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct HomeLayout {
    pub greeting: bool,
    /// In the order they show.
    pub rows: Vec<RowChoice<HomeRow>>,
}

impl Default for HomeLayout {
    fn default() -> Self {
        use HomeRow::{Apps, Favourites, Games, Last, Library, Most, New, News, Next, Pinned, Stores, Unplayed};
        let rows = [(Pinned, true), (Last, true), (Next, true), (Stores, true), (Library, true), (New, true), (Favourites, false), (News, true), (Most, false), (Unplayed, false), (Apps, false), (Games, true)];
        Self { greeting: true, rows: rows.map(|(row, show)| RowChoice { row, show }).to_vec() }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProfileRow {
    Totals,
    Week,
    Year,
    Badges,
    Platforms,
    Favourites,
    Most,
    Finished,
    Achievements,
    Top,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ProfileLayout {
    /// In the order they show.
    pub rows: Vec<RowChoice<ProfileRow>>,
}

impl Default for ProfileLayout {
    fn default() -> Self {
        use ProfileRow::{Achievements, Badges, Favourites, Finished, Most, Platforms, Top, Totals, Week, Year};
        Self { rows: [Totals, Top, Week, Year, Badges, Platforms, Favourites, Most, Finished, Achievements].map(|row| RowChoice { row, show: true }).to_vec() }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibraryStyle {
    #[default]
    Covers,
    List,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CoverSize {
    Small,
    #[default]
    Medium,
    Large,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibrarySort {
    #[default]
    Recent,
    Oldest,
    /// By how near every achievement is to being unlocked.
    Closest,
    Most,
    Least,
    Name,
    /// By name, from Z to A.
    Reverse,
    Size,
    Smallest,
    /// By the owner's own rating.
    Rated,
}

/// The headings the Library is split under.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibraryGroup {
    #[default]
    None,
    Store,
    /// Who made each game.
    Maker,
    Collection,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct LibraryLayout {
    pub style: LibraryStyle,
    /// Only used for covers.
    pub size: CoverSize,
    pub sort: LibrarySort,
    pub group: LibraryGroup,
    /// Whether resting the mouse on a cover shows more about its game, here and on other pages.
    pub look: bool,
    /// What each game says under its name.
    pub playtime: bool,
    pub stores: bool,
    pub accounts: bool,
}

impl Default for LibraryLayout {
    fn default() -> Self {
        Self { style: LibraryStyle::default(), size: CoverSize::default(), sort: LibrarySort::default(), group: LibraryGroup::default(), look: true, playtime: true, stores: true, accounts: true }
    }
}

/// What happens when an achievement unlocks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PopupChoice {
    pub show: bool,
    /// Only used if they show.
    pub sound: bool,
}

/// The sounds a pop-up can make.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sound {
    #[default]
    Tap,
    Glass,
    Velvet,
    Dawn,
    /// From the owner's own file.
    Own,
}

/// Which sound a pop-up makes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct SoundChoice {
    pub chosen: Sound,
    /// What the owner's own file was called. None until they add one.
    pub own: Option<String>,
    /// Out of 100.
    pub volume: u8,
}

impl Default for SoundChoice {
    fn default() -> Self {
        // The owner asked for it to be quiet.
        Self { chosen: Sound::default(), own: None, volume: 40 }
    }
}

/// What was played today and in the 6 days before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Week {
    pub minutes: u64,
    /// The part of `minutes` that a store counted while Aether was closed. Nobody knows which days it was on.
    pub missed_minutes: u64,
    /// Oldest first, and always 7. Only what Aether timed.
    pub days: Vec<WeekDay>,
    pub game_count: usize,
    /// The game played most.
    pub most: Option<String>,
    /// The day Aether first timed a game, if the week had already begun.
    pub since: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WeekDay {
    /// Such as "2027-01-17".
    pub day: String,
    pub minutes: u64,
}

/// One game's play today and in the 13 days before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayDays {
    /// Only what Aether timed.
    pub minutes: u64,
    /// What a store counted while Aether was closed. Nobody knows which days it was on, so it isn't in `minutes`.
    pub missed_minutes: u64,
    /// Oldest first, and always 14.
    pub days: Vec<WeekDay>,
    /// The day Aether first timed any game.
    pub since: Option<String>,
    /// The same as in `LibraryGame`, but up to date while the game is open.
    pub minutes_timed: u64,
    /// Each time it was played, newest first. Only the last ones.
    pub history: Vec<PastPlay>,
    /// When in the day it has been played, for as long as Aether has timed it.
    pub times: DayParts,
}

/// The minutes played in each part of the day, where the owner is. `recaps::part_of` says when each one starts.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct DayParts {
    pub morning: u64,
    pub afternoon: u64,
    pub evening: u64,
    pub night: u64,
}

/// Something to earn in Aether, and how far the owner has got.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Badge {
    pub id: &'static str,
    /// Never more than `goal`.
    pub done: u64,
    pub goal: u64,
    /// When Aether noticed it was earned. None until it is.
    pub earned: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Badges {
    pub all: Vec<Badge>,
    /// The ones earned since Aether last looked.
    pub fresh: Vec<&'static str>,
}

/// Something for Nimbus, or for his room.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NimbusItem {
    pub id: &'static str,
    /// What it goes instead of, such as "head". Any number of "thing"s fit.
    pub place: &'static str,
    /// In stardust.
    pub price: u32,
    pub unlocked: bool,
    /// Whether he has it on, or it is in his room.
    pub used: bool,
}

/// What Nimbus gets for the owner's achievements. There is no other way to get any.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stardust {
    pub balance: u32,
    /// How much there has been altogether.
    pub earned: u32,
    /// How much of it is new since Aether last looked, and for how many achievements.
    pub fresh: u32,
    pub fresh_for: u32,
    pub items: Vec<NimbusItem>,
}

/// What there is after unlocking or using something. The message is empty when it worked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StardustChange {
    pub ok: bool,
    pub message: String,
    pub stardust: Stardust,
}

/// One time a game was played, as Aether timed it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PastPlay {
    pub started: String,
    pub minutes: u64,
    /// Whether Aether saw it close. If not, it's still open, or was played for longer than this.
    pub finished: bool,
}

/// How much room is left on one of this PC's drives.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    /// Such as "C:".
    pub name: String,
    pub free_bytes: u64,
}

/// What was played each day for the last year.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PlayYear {
    /// Oldest first. The first is always a Monday and the last is today, 53 weeks in all. Only what Aether timed.
    pub days: Vec<YearDay>,
    /// The day Aether first timed a game, if that was after the first of them.
    pub since: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct YearDay {
    /// Such as "2027-01-17".
    pub day: String,
    pub minutes: u64,
    /// The game played most.
    pub most: Option<String>,
}

/// What is saved about the owner's profile.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ProfileChoice {
    pub name: Option<String>,
    /// One of `profile::PICTURES`, or None for the owner's own. Before they choose, this and `own_added` are both None.
    pub picture: Option<String>,
    /// When the owner added their own picture, in milliseconds since 1970. None until they do.
    pub own_added: Option<i64>,
    pub status: Option<String>,
}

/// The owner's profile, as the page shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Profile {
    pub name: Option<String>,
    /// One of `profile::PICTURES`, or None for the owner's own.
    pub picture: Option<String>,
    /// The address of the owner's own picture, whether or not it is the one chosen. None until they add one.
    pub own: Option<String>,
    /// What they are up to, in their own words.
    pub status: Option<String>,
}

/// One the owner has unlocked, with its game.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileAchievement {
    pub game_id: String,
    pub game: String,
    pub id: String,
    pub name: String,
    pub description: String,
    pub unlocked_at: Option<String>,
    pub rarity: Option<f64>,
    pub picture: Option<String>,
}

/// Achievements across every game, as far as its store has saved them on this PC.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct ProfileAchievements {
    pub unlocked: usize,
    pub total: usize,
    /// How many games those are in.
    pub games: usize,
    /// The ids of games with every one unlocked, the last one finished first.
    pub finished: Vec<String>,
    /// The ids of games Nimbus has a trophy for. Some may have got more achievements since, so they aren't all in `finished`.
    pub trophies: Vec<String>,
    /// The newest first.
    pub latest: Vec<ProfileAchievement>,
    /// The ones the fewest players have first.
    pub rarest: Vec<ProfileAchievement>,
    /// When the oldest one was unlocked.
    pub first: Option<String>,
}

/// A game Nimbus has a trophy for, because every achievement in it was unlocked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trophy {
    pub game_id: String,
    /// When the last one was unlocked, or None if the store didn't note it.
    pub finished: Option<String>,
    /// How many there were then.
    pub achievements: usize,
    /// How many the game has been given since. It keeps its trophy.
    pub added: usize,
}

/// How far the owner is through a game's achievements.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrophyStart {
    pub game_id: String,
    pub unlocked: usize,
    pub total: usize,
}

/// One the owner has put up in Nimbus's room.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShownAchievement {
    pub game_id: String,
    pub id: String,
}

/// Nimbus's room, on the owner's profile.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Room {
    /// The last one finished first.
    pub trophies: Vec<Trophy>,
    /// The closest to a trophy first.
    pub started: Vec<TrophyStart>,
    /// Every achievement that could go on show.
    pub unlocked: Vec<ProfileAchievement>,
    /// None until the owner chooses, when the page picks some.
    pub shown: Option<Vec<ShownAchievement>>,
}

/// What one pop-up says.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Popup {
    pub title: String,
    pub description: String,
    pub game: String,
    pub picture: Option<String>,
    /// Whether it's about a price instead of an achievement, so its picture is a game's wide cover.
    pub price: bool,
}

/// The keys that can open the overlay. None of them is what another store's or graphics card's overlay starts with.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Shortcut {
    #[serde(rename = "Alt+O")]
    AltO,
    #[serde(rename = "Alt+Home")]
    AltHome,
    #[serde(rename = "Shift+F8")]
    ShiftF8,
    #[serde(rename = "Ctrl+Shift+O")]
    CtrlShiftO,
}

/// Whether the overlay can be opened, and how.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct OverlayChoice {
    pub show: bool,
    pub shortcut: Shortcut,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct OverlayState {
    #[serde(flatten)]
    pub choice: OverlayChoice,
    /// Whether another program already has the shortcut, so it does nothing in Aether.
    pub taken: bool,
}

/// A game or app from the library that is open now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RunningGame {
    pub id: String,
    /// When its program started. None if Windows won't say.
    pub since: Option<String>,
}

/// The game that has just closed, for the card on Home.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JustPlayed {
    /// The game's id in the library.
    pub game: String,
    /// The store whose copy was played.
    pub store: StoreId,
    pub started: String,
    pub ended: String,
    /// Without any time the PC was asleep.
    pub minutes: u64,
    /// The ones unlocked meanwhile, newest first. None if the game has none, or if Aether can't tell.
    pub achievements: Option<Vec<Achievement>>,
    /// Why Aether can't tell. Empty if it can.
    pub problem: String,
}

/// A month or a year of play. Anything that isn't known is None or empty, never a guess.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recap {
    /// Such as "2027-01", or "2027" for a year.
    pub id: String,
    /// Whether the month or year hasn't ended yet.
    pub so_far: bool,
    /// The last day it can be opened from the top bar, such as "2027-02-03".
    pub closes: String,
    pub minutes: u64,
    /// The part of `minutes` that a store counted while Aether was closed. Nobody knows which days it was on.
    pub missed_minutes: u64,
    /// How many days had any play that Aether timed.
    pub days: u32,
    pub game_count: usize,
    /// The most played first, up to 5.
    pub games: Vec<RecapGame>,
    /// The most played first.
    pub stores: Vec<RecapStore>,
    pub longest: Option<LongestSession>,
    /// 0 is Monday.
    pub busiest_weekday: Option<u32>,
    pub achievements: Option<RecapAchievements>,
    /// The minutes in each month, for a year. Empty for a month.
    pub months: Vec<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RecapGame {
    pub id: String,
    pub name: String,
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub minutes: u64,
    /// 0 if only its store counted it.
    pub sessions: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecapStore {
    /// None for games in more than one store, from before Aether noted which copy was played.
    pub store: Option<StoreId>,
    pub minutes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LongestSession {
    pub game: String,
    pub minutes: u64,
    /// The day it started, such as "2027-01-17".
    pub day: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RecapAchievements {
    pub count: usize,
    pub games: usize,
    /// The one the fewest players have. None if no store has saved that.
    pub rarest: Option<RarestAchievement>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RarestAchievement {
    pub name: String,
    pub game: String,
    pub rarity: f64,
}

/// Which recaps there are.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Recaps {
    /// The ids of those in the top bar now, a year before a month.
    pub open: Vec<String>,
    /// The one that should fill the window, because it hasn't yet.
    pub due: Option<String>,
    /// The newest first.
    pub past: Vec<PastRecap>,
}

/// An older one, for the list in the Library.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PastRecap {
    pub id: String,
    pub minutes: u64,
    /// The game played most.
    pub game: String,
    pub cover: Option<String>,
}

/// What the overlay shows about the game behind it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GameInFront {
    pub name: String,
    pub cover: Option<String>,
    /// When its program started. None if Windows won't say.
    pub since: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OverlayView {
    pub shortcut: Shortcut,
    /// None if what is behind isn't a game in the library.
    pub game: Option<GameInFront>,
}

/// What is playing in another program, such as Spotify.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Song {
    /// What Windows calls the program, so that a button goes to the one that is shown.
    pub player: String,
    /// What people call it. None if Aether doesn't know.
    pub app: Option<String>,
    pub title: String,
    /// Empty if the program doesn't say.
    pub artist: String,
    /// The picture itself, as a `data:` address.
    pub picture: Option<String>,
    pub playing: bool,
    pub can_pause: bool,
    pub can_skip: bool,
    pub can_go_back: bool,
}

/// The buttons beside a song.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SongButton {
    /// Plays or pauses.
    Play,
    Skip,
    Back,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AccountState {
    Unavailable,
    Ready,
    Connected,
    Hidden,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreAccount {
    pub store: StoreId,
    pub state: AccountState,
    /// When the list that was checked longest ago was checked.
    pub checked_at: Option<String>,
    pub problem: Option<String>,
    /// Each account that is connected, in the order they were.
    pub accounts: Vec<ConnectedAccount>,
    /// Accounts that have used the store on this PC and aren't connected.
    pub others: Vec<StorePerson>,
}

/// An account as its store shows it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorePerson {
    pub id: String,
    pub name: Option<String>,
    pub picture: Option<String>,
    /// Whether the store's app is using this one.
    pub in_use: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedAccount {
    #[serde(flatten)]
    pub person: StorePerson,
    pub checked_at: String,
    pub problem: Option<String>,
}

/// In the order they are listed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DownloadStatus {
    Downloading,
    Installing,
    Preparing,
    Waiting,
    Paused,
    Stopped,
}

/// An installed game whose store has an update for it. Most stores put it in before the game starts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WaitingUpdate {
    /// The game's id, which another store's copy can share.
    pub id: String,
    pub store: StoreId,
}

/// A download or update that a store's own records say has finished.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishedDownload {
    /// The game's id, which another finished download can share.
    pub id: String,
    pub name: String,
    pub cover: Option<String>,
    pub store: StoreId,
    pub update: bool,
    /// How large the download was, if the store said.
    pub total_bytes: Option<u64>,
    pub finished_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Speed {
    pub mbps: f64,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDownload {
    pub id: String,
    pub name: String,
    pub cover: Option<String>,
    pub store: StoreId,
    pub status: DownloadStatus,
    pub update: bool,
    pub total_bytes: Option<u64>,
    pub done_bytes: Option<u64>,
    pub estimated: bool,
    pub speed: Option<Speed>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReducedGame {
    pub id: String,
    pub name: String,
    pub cover: Option<String>,
    pub pence: u32,
    pub was: u32,
    pub ends: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreNews {
    pub store: StoreId,
    pub checked_at: Option<String>,
    pub name: Option<String>,
    pub banner: Option<String>,
    pub count: Option<u64>,
    pub games: Vec<ReducedGame>,
    pub failed: bool,
}

/// What a post about a game is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PostKind {
    /// A new version of the game, usually with notes on what changed.
    Update,
    /// Something to watch live.
    Stream,
    /// Anything else its makers have to say.
    News,
}

/// Something the makers of a game in the library have posted.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePost {
    pub id: String,
    /// The game's id in the library.
    pub game_id: String,
    pub title: String,
    /// How it starts, as plain text.
    pub summary: Option<String>,
    pub kind: PostKind,
    /// Whether there is a video in it.
    pub video: bool,
    /// None to use the game's own picture.
    pub picture: Option<String>,
    pub at: String,
}

/// A piece of a post, which can have others inside.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PostPart {
    Text { text: String },
    Bold { inside: Vec<Self> },
    Italic { inside: Vec<Self> },
    Underline { inside: Vec<Self> },
    Struck { inside: Vec<Self> },
    /// `link` is its number, to open it by. `site` is where it goes, such as "example.com".
    Link { link: usize, site: String, inside: Vec<Self> },
    Paragraph { inside: Vec<Self> },
    /// The level is 2 or 3.
    Heading { level: u8, inside: Vec<Self> },
    List { ordered: bool, inside: Vec<Self> },
    Item { inside: Vec<Self> },
    Table { inside: Vec<Self> },
    Row { inside: Vec<Self> },
    Cell { head: bool, inside: Vec<Self> },
    Quote { inside: Vec<Self> },
    Spoiler { inside: Vec<Self> },
    Rule,
    /// `src` is an address the window can show.
    Picture {
        #[serde(skip)]
        picture: usize,
        src: String,
    },
    /// A video to open in the browser by its link's number, or on the post's own page if it has none.
    Video { link: Option<usize> },
}

impl PostPart {
    pub fn inside_mut(&mut self) -> &mut [Self] {
        match self {
            Self::Bold { inside } | Self::Italic { inside } | Self::Underline { inside } | Self::Struck { inside } | Self::Link { inside, .. } | Self::Paragraph { inside }
            | Self::Heading { inside, .. } | Self::List { inside, .. } | Self::Item { inside } | Self::Table { inside } | Self::Row { inside } | Self::Cell { inside, .. }
            | Self::Quote { inside } | Self::Spoiler { inside } => inside,
            Self::Text { .. } | Self::Rule | Self::Picture { .. } | Self::Video { .. } => &mut [],
        }
    }
}

/// A whole post, to read in Aether.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PostPage {
    /// Empty if only its start is saved.
    pub parts: Vec<PostPart>,
    /// Whether it has pictures on sites other than Steam's, which are left out.
    pub left_out: bool,
}

/// A guide that a player has written about a game on Steam.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct GuideCard {
    pub id: String,
    pub title: String,
    pub summary: Option<String>,
    /// The name its writer shows on Steam.
    pub author: Option<String>,
    pub picture: Option<String>,
    /// How many out of 100 voted for it. None if few people have voted.
    pub liked: Option<u8>,
    pub updated: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct GuideList {
    pub guides: Vec<GuideCard>,
    /// Why there are none, in words to show the owner.
    pub problem: Option<String>,
    /// Whether the owner has to connect Steam first.
    pub connect: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct GuideSection {
    pub title: Option<String>,
    pub parts: Vec<PostPart>,
}

/// A whole guide, to read in Aether.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidePage {
    pub sections: Vec<GuideSection>,
    /// Whether it has pictures that Aether couldn't get from Steam's sites.
    pub left_out: bool,
    pub problem: Option<String>,
}

/// A part of a game's community on Steam, to open in the browser.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Community {
    Guides,
    Discussions,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameNews {
    /// When the game that was checked longest ago was checked, or None if none have been.
    pub checked_at: Option<String>,
    /// Newest first.
    pub posts: Vec<GamePost>,
    /// Whether Steam couldn't be reached the last time Aether asked.
    pub failed: bool,
}

/// What happened after asking for something, in words to show the owner.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ActionResult {
    pub ok: bool,
    pub message: String,
}

impl ActionResult {
    pub fn worked(message: impl Into<String>) -> Self {
        Self { ok: true, message: message.into() }
    }

    pub fn failed(message: impl Into<String>) -> Self {
        Self { ok: false, message: message.into() }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StoreCheck {
    pub ok: bool,
    pub message: String,
    pub store: Option<StoreData>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TagCheck {
    #[serde(flatten)]
    pub check: StoreCheck,
    /// The stores with more games to load for these tags.
    pub more: Vec<StoreId>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MakerCheck {
    #[serde(flatten)]
    pub check: StoreCheck,
    pub more: Vec<StoreId>,
    pub maker: StoreMaker,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AccountCheck {
    pub ok: bool,
    pub message: String,
    pub checked: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateStep {
    /// Nothing is being installed.
    #[default]
    None,
    Downloading,
    Installing,
    Failed,
}

/// How Aether's own updates are going.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
    /// False for a copy that GitHub didn't build, which can't tell what is newer than itself.
    pub possible: bool,
    /// Which build this is. Each one GitHub makes has a higher number.
    pub build: u64,
    /// Whether to install an update as Aether opens, without being asked.
    pub on_opening: bool,
    /// When GitHub last answered, since Aether was opened.
    pub checked_at: Option<String>,
    /// When Aether will ask again, if GitHub said it was asked too often.
    pub retry_at: Option<String>,
    /// The version of a newer build, such as "v0.15".
    pub available: Option<String>,
    pub step: UpdateStep,
    /// How much has been downloaded, out of 100.
    pub percent: u8,
    pub problem: Option<String>,
}
