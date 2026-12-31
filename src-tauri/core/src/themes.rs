//! The owner's theme, and the colours Windows needs for the window's own bar. The rest of each theme is in `themes.css`.

use chrono::{Datelike, NaiveDate};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Theme {
    pub id: &'static str,
    pub dark: bool,
    pub bg: (u8, u8, u8),
    pub mute: (u8, u8, u8),
}

const fn theme(id: &'static str, dark: bool, bg: u32, mute: u32) -> Theme {
    const fn parts(colour: u32) -> (u8, u8, u8) {
        ((colour >> 16) as u8, (colour >> 8) as u8, colour as u8)
    }
    Theme { id, dark, bg: parts(bg), mute: parts(mute) }
}

/// A test keeps these the same as `themes.css`.
pub const THEMES: [Theme; 12] = [
    theme("dark", true, 0x181818, 0xababab),
    theme("black", true, 0x000000, 0xa6a6a6),
    theme("first-light", true, 0x1b2559, 0xb9c4ea),
    theme("ocean", true, 0x0b2530, 0x9fc3cd),
    theme("forest", true, 0x13231b, 0xa6c2b1),
    theme("plum", true, 0x26142b, 0xcbacd2),
    theme("ember", true, 0x241511, 0xd2b0a3),
    theme("high-contrast", true, 0x000000, 0xffffff),
    theme("light", false, 0xffffff, 0x626262),
    theme("paper", false, 0xf4ecdc, 0x645441),
    theme("mist", false, 0xecf2f8, 0x4a5d6e),
    theme("rose", false, 0xfceef0, 0x754a54),
];

/// Colours for a time of year, in place of the owner's own theme while it lasts.
#[derive(Debug)]
pub struct Season {
    pub id: &'static str,
    /// Which one is used goes by the owner's own theme.
    dark: Theme,
    light: Theme,
    is_on: fn(NaiveDate) -> bool,
}

/// The same as in `src/shared/seasons.ts`. Tests keep the colours and the days the same.
pub const SEASONS: [Season; 1] = [Season {
    id: "new-year",
    dark: theme("new-year", true, 0x12142e, 0xb6b9d6),
    light: theme("new-year-light", false, 0xfbf6e9, 0x5d5670),
    is_on: |day| matches!((day.month(), day.day()), (12, 31) | (1, 1)),
}];

pub fn season_on(day: NaiveDate) -> Option<&'static Season> {
    SEASONS.iter().find(|season| (season.is_on)(day))
}

/// The theme to show. High contrast always stays, because someone may need it to read.
pub fn dressed(theme: &'static Theme, season: Option<&'static Season>) -> &'static Theme {
    match season {
        Some(season) if theme.id != "high-contrast" => if theme.dark { &season.dark } else { &season.light },
        _ => theme,
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeChoice {
    pub match_windows: bool,
    /// Used when not matching Windows.
    pub theme: String,
    /// Used when matching Windows.
    pub dark: String,
    pub light: String,
}

impl Default for ThemeChoice {
    fn default() -> Self {
        Self { match_windows: false, theme: "dark".into(), dark: "dark".into(), light: "light".into() }
    }
}

fn find(id: &str) -> Option<&'static Theme> {
    THEMES.iter().find(|theme| theme.id == id)
}

/// Checks a choice from the interface or the database. None if any of it is wrong.
pub fn read_theme_choice(value: &Value) -> Option<ThemeChoice> {
    let choice = ThemeChoice::deserialize(value).ok()?;
    let right = find(&choice.theme).is_some() && find(&choice.dark)?.dark && !find(&choice.light)?.dark;
    right.then_some(choice)
}

pub fn theme_in_use(choice: &ThemeChoice, windows_is_dark: bool) -> &'static Theme {
    let id = match (choice.match_windows, windows_is_dark) {
        (false, _) => &choice.theme,
        (true, true) => &choice.dark,
        (true, false) => &choice.light,
    };
    find(id).unwrap_or(&THEMES[0])
}

/// The sizes to step through, in per cent.
pub const ZOOM_LEVELS: [u32; 11] = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
pub const DEFAULT_ZOOM: u32 = 100;

/// None if it isn't one of the steps.
pub fn read_zoom(value: &Value) -> Option<u32> {
    let zoom = u32::try_from(value.as_u64()?).ok()?;
    ZOOM_LEVELS.contains(&zoom).then_some(zoom)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn refuses_choices_that_arent_real_themes() {
        let good = json!({ "matchWindows": false, "theme": "dark", "dark": "dark", "light": "light" });
        assert_eq!(read_theme_choice(&good), Some(ThemeChoice::default()));
        for (key, bad) in [("theme", json!("neon")), ("dark", json!("light")), ("light", json!("dark")), ("matchWindows", json!(1))] {
            let mut choice = good.clone();
            choice[key] = bad;
            assert_eq!(read_theme_choice(&choice), None);
        }
        for bad in [Value::Null, json!("dark"), json!({})] {
            assert_eq!(read_theme_choice(&bad), None);
        }
    }

    #[test]
    fn follows_windows_only_when_asked_to() {
        let mut choice = ThemeChoice { match_windows: false, theme: "plum".into(), dark: "plum".into(), light: "paper".into() };
        assert_eq!(theme_in_use(&choice, false).id, "plum");
        choice.match_windows = true;
        assert_eq!(theme_in_use(&choice, true).id, "plum");
        assert_eq!(theme_in_use(&choice, false).id, "paper");
    }

    #[test]
    fn knows_when_each_season_is_on() {
        let on = |year, month, day| season_on(NaiveDate::from_ymd_opt(year, month, day).unwrap()).map(|season| season.id);
        assert_eq!([on(2026, 12, 30), on(2027, 1, 2), on(2027, 7, 1)], [None; 3]);
        assert_eq!([on(2026, 12, 31), on(2027, 1, 1)], [Some("new-year"); 2]);
    }

    #[test]
    fn dresses_up_dark_and_light_themes_but_never_high_contrast() {
        let season = Some(&SEASONS[0]);
        let shown = |id| dressed(find(id).unwrap(), season).id;
        assert_eq!([shown("ocean"), shown("rose"), shown("high-contrast")], ["new-year", "new-year-light", "high-contrast"]);
        assert_eq!(dressed(&THEMES[3], None).id, "ocean");
    }

    #[test]
    fn gives_the_window_the_same_colours_as_the_page() {
        let css = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/renderer/styles/themes.css")).unwrap();
        for Theme { id, dark, bg, mute } in THEMES.into_iter().chain(SEASONS.iter().flat_map(|season| [season.dark, season.light])) {
            let rule = css.lines().find(|line| line.starts_with(&format!("[data-theme=\"{id}\"]"))).unwrap();
            let hex = |(r, g, b): (u8, u8, u8)| format!("#{r:02x}{g:02x}{b:02x}");
            assert!(rule.contains(&format!("--bg: {};", hex(bg))), "{id}");
            assert!(rule.contains(&format!("--mute: {};", hex(mute))), "{id}");
            assert!(rule.contains(if dark { "color-scheme: dark;" } else { "color-scheme: light;" }), "{id}");
        }
    }

    #[test]
    fn only_accepts_real_zoom_steps() {
        assert_eq!(read_zoom(&json!(125)), Some(125));
        for bad in [json!(101), json!("100"), json!(-50), json!(null), json!(100.5)] {
            assert_eq!(read_zoom(&bad), None);
        }
    }
}
