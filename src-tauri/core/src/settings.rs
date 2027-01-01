use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::database::Database;
use crate::shared::{ActionResult, Guessing, Layout, OverlayChoice, PopupChoice, ProfileChoice, Shortcut, ShownAchievement, SoundChoice};
use crate::themes::{DEFAULT_ZOOM, Theme, ThemeChoice, dressed, read_theme_choice, read_zoom, season_on, theme_in_use};
use crate::time;
use crate::turns::lock;

/// Where a copy that was in use before Nimbus showed what's new carries on from. The next few versions had something to show.
const BEFORE_NIMBUS: &str = "v0.43";

/// The owner's choices. If the database can't be opened it is left as it is,
/// and Aether carries on with choices that last until it closes.
pub struct Settings {
    db: Database,
    current: Mutex<Choices>,
}

/// Where the window was when it was last closed, in the screen's own dots.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Place {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximised: bool,
}

#[derive(Clone)]
struct Choices {
    theme: ThemeChoice,
    seasonal: bool,
    game_colours: bool,
    zoom: u32,
    online: bool,
    update_on_opening: bool,
    show_accounts: bool,
    stay_in_tray: bool,
    menu_sounds: bool,
    price_popups: bool,
    free_popups: bool,
    popups: PopupChoice,
    sound: SoundChoice,
    overlay: OverlayChoice,
    layout: Layout,
    profile: ProfileChoice,
    on_show: Option<Vec<ShownAchievement>>,
    showcased: Option<String>,
}

impl Settings {
    pub fn new(db: Database) -> Self {
        let read = |key| read(&db, key);
        // Nothing is saved until Aether has been used.
        let used = db.with(|db| db.query_row("SELECT EXISTS (SELECT 1 FROM setting)", [], |row| row.get(0))).unwrap_or(false);
        let current = Choices {
            theme: read_theme_choice(&read("theme")).unwrap_or_default(),
            seasonal: read("seasonal") != Value::Bool(false),
            game_colours: read("game_colours") != Value::Bool(false),
            zoom: read_zoom(&read("zoom")).unwrap_or(DEFAULT_ZOOM),
            // Online unless the owner has chosen Offline.
            online: read("online") != Value::Bool(false),
            update_on_opening: read("update_on_opening") == Value::Bool(true),
            show_accounts: read("show_accounts") != Value::Bool(false),
            stay_in_tray: read("stay_in_tray") != Value::Bool(false),
            menu_sounds: read("menu_sounds") == Value::Bool(true),
            price_popups: read("price_popups") != Value::Bool(false),
            free_popups: read("free_popups") != Value::Bool(false),
            popups: serde_json::from_value(read("popups")).unwrap_or(PopupChoice { show: true, sound: true }),
            sound: serde_json::from_value(read("sound")).unwrap_or_default(),
            overlay: serde_json::from_value(read("overlay")).unwrap_or(OverlayChoice { show: true, shortcut: Shortcut::AltO }),
            layout: serde_json::from_value::<Layout>(read("layout")).unwrap_or_default().complete(),
            profile: serde_json::from_value(read("profile")).unwrap_or_default(),
            on_show: serde_json::from_value(read("on_show")).unwrap_or_default(),
            showcased: read("showcased").as_str().or(used.then_some(BEFORE_NIMBUS)).map(Into::into),
        };
        Self { db, current: Mutex::new(current) }
    }

    pub fn theme(&self) -> ThemeChoice {
        lock(&self.current).theme.clone()
    }

    /// Whether Aether dresses up for times of year such as New Year.
    pub fn seasonal(&self) -> bool {
        lock(&self.current).seasonal
    }

    pub fn save_seasonal(&self, on: bool) -> ActionResult {
        lock(&self.current).seasonal = on;
        if self.save("seasonal", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Whether a game's page takes its colours from the game's pictures.
    pub fn game_colours(&self) -> bool {
        lock(&self.current).game_colours
    }

    pub fn save_game_colours(&self, on: bool) -> ActionResult {
        lock(&self.current).game_colours = on;
        if self.save("game_colours", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// The theme to show today.
    pub fn theme_today(&self, windows_is_dark: bool) -> Theme {
        let season = self.seasonal().then(|| season_on(time::local_day(time::now()))).flatten();
        dressed(theme_in_use(&self.theme(), windows_is_dark), season)
    }

    pub fn zoom(&self) -> u32 {
        lock(&self.current).zoom
    }

    pub fn online(&self) -> bool {
        lock(&self.current).online
    }

    pub fn save_online(&self, online: bool) -> ActionResult {
        lock(&self.current).online = online;
        ActionResult::worked(if self.save("online", json!(online)) {
            String::new()
        } else {
            let now = if online { "Online" } else { "Offline" };
            format!("Aether is {now}, but couldn’t save that, so it may be different next time you open it.")
        })
    }

    /// Whether to install an update as Aether opens, instead of waiting for the owner to press Update.
    pub fn update_on_opening(&self) -> bool {
        lock(&self.current).update_on_opening
    }

    pub fn save_update_on_opening(&self, on: bool) -> ActionResult {
        lock(&self.current).update_on_opening = on;
        if self.save("update_on_opening", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Whether each game says which connected account has it.
    pub fn show_accounts(&self) -> bool {
        lock(&self.current).show_accounts
    }

    pub fn save_show_accounts(&self, on: bool) -> ActionResult {
        lock(&self.current).show_accounts = on;
        if self.save("show_accounts", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Whether closing the window leaves Aether running, with its icon in the tray.
    pub fn stay_in_tray(&self) -> bool {
        lock(&self.current).stay_in_tray
    }

    pub fn save_stay_in_tray(&self, on: bool) -> ActionResult {
        lock(&self.current).stay_in_tray = on;
        if self.save("stay_in_tray", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Whether the page makes a soft click as the owner moves around. The page makes the sound itself.
    pub fn menu_sounds(&self) -> bool {
        lock(&self.current).menu_sounds
    }

    pub fn save_menu_sounds(&self, on: bool) -> ActionResult {
        lock(&self.current).menu_sounds = on;
        if self.save("menu_sounds", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// How Guess the game was going when it was last played. None if it never was.
    pub fn guessing(&self) -> Option<Guessing> {
        serde_json::from_value(read(&self.db, "guessing")).ok()
    }

    pub fn save_guessing(&self, guessing: &Guessing) -> ActionResult {
        if self.save("guessing", json!(guessing)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save your guess, so today’s puzzle may start again next time.")
    }

    /// Whether to show a pop-up when a game on the wishlist costs less.
    pub fn price_popups(&self) -> bool {
        lock(&self.current).price_popups
    }

    pub fn save_price_popups(&self, on: bool) -> ActionResult {
        lock(&self.current).price_popups = on;
        if self.save("price_popups", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Whether to show a pop-up when a store gives a game away.
    pub fn free_popups(&self) -> bool {
        lock(&self.current).free_popups
    }

    pub fn save_free_popups(&self, on: bool) -> ActionResult {
        lock(&self.current).free_popups = on;
        if self.save("free_popups", json!(on)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Whether to show a pop-up for each achievement, and play its sound.
    pub fn popups(&self) -> PopupChoice {
        lock(&self.current).popups
    }

    pub fn save_popups(&self, choice: PopupChoice) -> ActionResult {
        lock(&self.current).popups = choice;
        if self.save("popups", json!(choice)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Which sound the pop-ups make, and how loud.
    pub fn sound(&self) -> SoundChoice {
        lock(&self.current).sound.clone()
    }

    pub fn save_sound(&self, choice: SoundChoice) -> ActionResult {
        lock(&self.current).sound = choice.clone();
        if self.save("sound", json!(choice)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// Whether the overlay can be opened over a game, and with which keys.
    pub fn overlay(&self) -> OverlayChoice {
        lock(&self.current).overlay
    }

    pub fn save_overlay(&self, choice: OverlayChoice) -> ActionResult {
        lock(&self.current).overlay = choice;
        if self.save("overlay", json!(choice)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// How the owner has arranged Home and the Library.
    pub fn layout(&self) -> Layout {
        lock(&self.current).layout.clone()
    }

    pub fn save_layout(&self, layout: Layout) -> ActionResult {
        let layout = layout.complete();
        lock(&self.current).layout = layout.clone();
        if self.save("layout", json!(layout)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// The owner's name and picture.
    pub fn profile(&self) -> ProfileChoice {
        lock(&self.current).profile.clone()
    }

    pub fn save_profile(&self, choice: ProfileChoice) -> ActionResult {
        lock(&self.current).profile = choice.clone();
        if self.save("profile", json!(choice)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// The achievements the owner has put up in Nimbus's room. None until they choose.
    pub fn on_show(&self) -> Option<Vec<ShownAchievement>> {
        lock(&self.current).on_show.clone()
    }

    pub fn save_on_show(&self, choice: Option<Vec<ShownAchievement>>) -> ActionResult {
        lock(&self.current).on_show.clone_from(&choice);
        if self.save("on_show", json!(choice)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save that, so it may be different next time you open it.")
    }

    /// The last version whose news the owner has seen, such as "v0.47.0". None if Aether is new on this PC.
    pub fn showcased(&self) -> Option<String> {
        lock(&self.current).showcased.clone()
    }

    /// Remembers that the owner has seen what's new in the version that is running. If this can't be saved, they only see it again.
    pub fn save_showcased(&self) {
        let version = concat!("v", env!("CARGO_PKG_VERSION"));
        lock(&self.current).showcased = Some(version.into());
        self.save("showcased", json!(version));
    }

    /// The last build Aether tried to install. If Aether is still older than it, that didn't work.
    pub fn tried_update(&self) -> Option<u64> {
        read(&self.db, "tried_update").as_u64()
    }

    /// False if it couldn't be written down.
    pub fn save_tried_update(&self, build: u64) -> bool {
        self.save("tried_update", json!(build))
    }

    pub fn save_theme(&self, choice: ThemeChoice) -> ActionResult {
        lock(&self.current).theme = choice.clone();
        if self.save("theme", json!(choice)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save your theme, so it will only last until you close Aether. Close it, open it again, then choose the theme once more.")
    }

    pub fn save_zoom(&self, percent: u32) -> ActionResult {
        lock(&self.current).zoom = percent;
        if self.save("zoom", json!(percent)) {
            return ActionResult::worked("");
        }
        ActionResult::failed("Aether couldn’t save your zoom, so it will only last until you close Aether. Close it, open it again, then set the zoom once more.")
    }

    pub fn place(&self) -> Option<Place> {
        serde_json::from_value(read(&self.db, "window")).ok()
    }

    /// If this doesn't work, the window only opens in its usual place.
    pub fn save_place(&self, place: Place) {
        self.save("window", json!(place));
    }

    fn save(&self, key: &str, value: Value) -> bool {
        save(&self.db, key, &value)
    }
}

/// False if it couldn't be written down.
pub(crate) fn save(db: &Database, key: &str, value: &Value) -> bool {
    const SAVE: &str = "INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value";
    db.with(|db| db.execute(SAVE, [key, &value.to_string()])).is_ok()
}

/// Null if it was never saved, or makes no sense.
pub(crate) fn read(db: &Database, key: &str) -> Value {
    db.with(|db| db.query_row("SELECT value FROM setting WHERE key = ?", [key], |row| row.get::<_, String>(0)))
        .ok()
        .and_then(|value| serde_json::from_str(&value).ok())
        .unwrap_or_default()
}
