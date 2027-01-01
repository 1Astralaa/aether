use std::path::Path;

use aether_core::database::Database;
use aether_core::settings::{Place, Settings};
use aether_core::shared::{GuessState, Guessing, HomeLayout, HomeRow, Layout, LibraryGroup, LibraryLayout, LibrarySort, LibraryStyle, OverlayChoice, PopupChoice, ProfileLayout, ProfileRow, RowChoice, Shortcut};
use aether_core::themes::ThemeChoice;
use rusqlite::Connection;

fn ocean() -> ThemeChoice {
    ThemeChoice { match_windows: true, theme: "ocean".into(), dark: "ocean".into(), light: "mist".into(), own: None }
}

fn open(file: &Path) -> Settings {
    Settings::new(Database::open(file).unwrap_or_else(|_| Database::unavailable()))
}

#[test]
fn starts_as_dark_online_and_full_size_then_keeps_the_last_choices_after_closing() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    let first = open(&file);
    assert_eq!((first.theme(), first.zoom(), first.online()), (ThemeChoice::default(), 100, true));
    assert!(first.save_theme(ThemeChoice { theme: "rose".into(), ..ThemeChoice::default() }).ok);
    assert!(first.save_theme(ocean()).ok && first.save_zoom(125).ok && first.save_online(false).ok);
    let second = open(&file);
    assert_eq!((second.theme(), second.zoom(), second.online()), (ocean(), 125, false));
}

#[test]
fn dresses_up_unless_the_owner_turned_that_off() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert!(open(&file).seasonal());
    assert!(open(&file).save_seasonal(false).ok);
    let settings = open(&file);
    assert!(!settings.seasonal());
    // Whatever today is.
    assert_eq!(settings.theme_today(true).id, "dark");
}

#[test]
fn matches_each_games_colours_unless_the_owner_turned_that_off() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert!(open(&file).game_colours());
    assert!(open(&file).save_game_colours(false).ok);
    assert!(!open(&file).game_colours());
}

#[test]
fn uses_dark_if_the_saved_choice_makes_no_sense() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    open(&file).save_theme(ocean());
    let db = Connection::open(&file).unwrap();
    for value in ["not json", "null", "{\"theme\":\"neon\"}"] {
        db.execute("UPDATE setting SET value = ?", [value]).unwrap();
        assert_eq!(open(&file).theme(), ThemeChoice::default());
    }
}

#[test]
fn leaves_a_damaged_database_alone_and_says_the_choice_wont_last() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    let damaged = "This is not a database. ".repeat(100);
    std::fs::write(&file, &damaged).unwrap();
    let settings = open(&file);
    let result = settings.save_theme(ocean());
    assert!(!result.ok && result.message.contains("couldn’t save"));
    assert_eq!(settings.theme(), ocean());
    assert_eq!(std::fs::read_to_string(&file).unwrap(), damaged);
}

#[test]
fn keeps_the_theme_from_an_older_database_and_leaves_one_from_a_newer_aether_alone() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    let db = Connection::open(&file).unwrap();
    db.execute_batch("CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT; PRAGMA user_version = 1").unwrap();
    db.execute("INSERT INTO setting VALUES ('theme', ?)", [serde_json::to_string(&ocean()).unwrap()]).unwrap();
    assert_eq!(open(&file).theme(), ocean());
    db.execute_batch("PRAGMA user_version = 999").unwrap();
    assert!(!open(&file).save_theme(ThemeChoice::default()).ok);
}

#[test]
fn remembers_where_the_window_was() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    let place = Place { x: -1200, y: 40, width: 1000, height: 700, maximised: true };
    assert_eq!(open(&file).place(), None);
    open(&file).save_place(place);
    assert_eq!(open(&file).place(), Some(place));
}

#[test]
fn names_accounts_on_games_until_the_owner_turns_it_off() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert!(open(&file).show_accounts());
    assert!(open(&file).save_show_accounts(false).ok);
    assert!(!open(&file).show_accounts());
}

#[test]
fn stays_in_the_tray_until_the_owner_turns_it_off() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert!(open(&file).stay_in_tray());
    assert!(open(&file).save_stay_in_tray(false).ok);
    assert!(!open(&file).stay_in_tray());
}

#[test]
fn makes_no_menu_sounds_until_the_owner_turns_them_on() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert!(!open(&file).menu_sounds());
    assert!(open(&file).save_menu_sounds(true).ok);
    assert!(open(&file).menu_sounds());
}

#[test]
fn remembers_todays_guesses() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert_eq!(open(&file).guessing(), None);
    let guessing = Guessing { day: "2027-01-01".into(), game: "steam:1".into(), guesses: vec!["steam:2".into()], state: GuessState::Playing, streak: 2, best: 4, solved: Some("2026-12-31".into()) };
    assert!(open(&file).save_guessing(&guessing).ok);
    assert_eq!(open(&file).guessing(), Some(guessing));
}

#[test]
fn shows_popups_with_sound_until_the_owner_turns_them_off() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert_eq!(open(&file).popups(), PopupChoice { show: true, sound: true });
    let quiet = PopupChoice { show: true, sound: false };
    assert!(open(&file).save_popups(quiet).ok);
    assert_eq!(open(&file).popups(), quiet);
}

#[test]
fn offers_the_overlay_until_the_owner_turns_it_off_and_keeps_its_shortcut() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert_eq!(open(&file).overlay(), OverlayChoice { show: true, shortcut: Shortcut::AltO });
    let off = OverlayChoice { show: false, shortcut: Shortcut::ShiftF8 };
    assert!(open(&file).save_overlay(off).ok);
    assert_eq!(open(&file).overlay(), off);
}

#[test]
fn keeps_how_each_page_is_arranged() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    assert_eq!(open(&file).layout(), Layout::default());
    let mut rows = HomeLayout::default().rows;
    rows.reverse();
    let library = LibraryLayout { style: LibraryStyle::List, sort: LibrarySort::Most, group: LibraryGroup::Maker, look: false, stores: false, ..LibraryLayout::default() };
    let mut profile = ProfileLayout::default();
    profile.rows.swap(0, 3);
    profile.rows[1].show = false;
    let layout = Layout { home: HomeLayout { greeting: false, rows }, library, profile };
    assert!(open(&file).save_layout(layout.clone()).ok);
    assert_eq!(open(&file).layout(), layout);
    // Each order has the name the page gives it.
    for name in ["recent", "oldest", "closest", "most", "least", "name", "reverse", "size", "smallest"] {
        let sort: LibrarySort = serde_json::from_value(name.into()).unwrap();
        let layout = Layout { library: LibraryLayout { sort, ..library }, ..Layout::default() };
        assert!(open(&file).save_layout(layout.clone()).ok);
        assert_eq!(open(&file).layout(), layout);
    }
}

#[test]
fn shows_each_row_once_even_if_the_saved_ones_are_incomplete() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("aether.db");
    let settings = open(&file);
    let news = |show| RowChoice { row: HomeRow::News, show };
    settings.save_layout(Layout { home: HomeLayout { greeting: true, rows: vec![news(false), news(true)] }, ..Layout::default() });
    let rows = settings.layout().home.rows;
    // The rows it leaves out go in their usual places.
    assert_eq!((rows.len(), rows[1].row, rows[7]), (HomeLayout::default().rows.len(), HomeRow::Last, news(false)));

    let only = RowChoice { row: ProfileRow::Achievements, show: false };
    settings.save_layout(Layout { profile: ProfileLayout { rows: vec![only, only] }, ..Layout::default() });
    let profile = settings.layout().profile.rows;
    assert_eq!((profile.len(), profile[0].row, profile[9]), (10, ProfileRow::Totals, only));

    // One saved by an older Aether, which had fewer rows and choices.
    let db = Connection::open(&file).unwrap();
    db.execute("UPDATE setting SET value = ? WHERE key = 'layout'", [r#"{"home":{"rows":[{"row":"library","show":true}]}}"#]).unwrap();
    let layout = open(&file).layout();
    assert_eq!((layout.home.rows.len(), layout.home.rows[1].row, layout.home.rows[2].row, layout.library, layout.profile), (rows.len(), HomeRow::Last, HomeRow::Next, LibraryLayout::default(), ProfileLayout::default()));
    assert_eq!(layout.home.rows.last().map(|choice| choice.row), Some(HomeRow::Games), "the mini games stay out of the way");

    db.execute("UPDATE setting SET value = ? WHERE key = 'layout'", [r#"{"home":{"rows":[{"row":"invented","show":true}]}}"#]).unwrap();
    assert_eq!(open(&file).layout(), Layout::default());
}

#[test]
fn shows_whats_new_only_after_an_update_and_once_for_each() {
    let folder = tempfile::tempdir().unwrap();
    let new = folder.path().join("new.db");
    assert_eq!(open(&new).showcased(), None);
    let used = folder.path().join("used.db");
    open(&used).save_zoom(125);
    assert_eq!(open(&used).showcased().as_deref(), Some("v0.43"));
    let settings = open(&used);
    settings.save_showcased();
    let running = Some(concat!("v", env!("CARGO_PKG_VERSION")));
    assert_eq!(settings.showcased().as_deref(), running);
    assert_eq!(open(&used).showcased().as_deref(), running);
}
