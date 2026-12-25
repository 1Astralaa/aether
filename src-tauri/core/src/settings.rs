use std::sync::Mutex;

use serde_json::{Value, json};

use crate::database::Database;
use crate::shared::ActionResult;
use crate::themes::{DEFAULT_ZOOM, ThemeChoice, read_theme_choice, read_zoom};
use crate::turns::lock;

/// The owner's choices. If the database can't be opened it is left as it is,
/// and Aether carries on with choices that last until it closes.
pub struct Settings {
    db: Database,
    current: Mutex<Choices>,
}

#[derive(Clone)]
struct Choices {
    theme: ThemeChoice,
    zoom: u32,
    online: bool,
}

impl Settings {
    pub fn new(db: Database) -> Self {
        let read = |key: &str| -> Value {
            db.with(|db| db.query_row("SELECT value FROM setting WHERE key = ?", [key], |row| row.get::<_, String>(0)))
                .ok()
                .and_then(|value| serde_json::from_str(&value).ok())
                .unwrap_or_default()
        };
        let current = Choices {
            theme: read_theme_choice(&read("theme")).unwrap_or_default(),
            zoom: read_zoom(&read("zoom")).unwrap_or(DEFAULT_ZOOM),
            // Online unless the owner has chosen Offline.
            online: read("online") != Value::Bool(false),
        };
        Self { db, current: Mutex::new(current) }
    }

    pub fn theme(&self) -> ThemeChoice {
        lock(&self.current).theme.clone()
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

    fn save(&self, key: &str, value: Value) -> bool {
        const SAVE: &str = "INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value";
        self.db.with(|db| db.execute(SAVE, [key, &value.to_string()])).is_ok()
    }
}
