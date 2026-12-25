//! The window itself: its size, its colours and its Windows title bar.

use std::sync::{Arc, Mutex, PoisonError};

use aether_core::settings::{Place, Settings};
use aether_core::themes::{ThemeChoice, theme_in_use};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{App, AppHandle, Manager, PhysicalPosition, PhysicalSize, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use crate::Aether;

const LABEL: &str = "main";
/// How much of the title bar has to be on a screen for the owner to be able to drag it.
const GRIP: i32 = 80;

/// Only Aether's own page, which is inside the program. While working on it, that is the development server.
fn is_own_page(url: &Url) -> bool {
    match (url.scheme(), url.host_str()) {
        ("tauri", Some("localhost")) | ("http", Some("tauri.localhost")) => true,
        ("http", Some("127.0.0.1")) => cfg!(dev) && url.port() == Some(5173),
        _ => false,
    }
}

pub fn open(app: &App, settings: &Settings) -> Result<(), Box<dyn std::error::Error>> {
    let zoomed = settings.zoom();
    let version = app.package_info().version.clone();
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::default())
        .title(format!("Aether v{}.{}", version.major, version.minor))
        .inner_size(1440.0, 900.0)
        .min_inner_size(720.0, 480.0)
        .prevent_overflow()
        .center()
        .visible(false)
        .browser_accelerator_keys(false)
        .general_autofill_enabled(false)
        // Nothing in Aether takes dropped files yet. Without this, Tauri reaches into the engine's own windows to listen for them.
        .disable_drag_drop_handler()
        .on_navigation(is_own_page)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .on_page_load(move |window, load| {
            // Shown once it has something to show, so it never flashes white.
            if load.event() == PageLoadEvent::Finished {
                zoom(&window, zoomed);
                let _ = window.show();
            }
        });
    #[cfg(windows)]
    let builder = builder.with_environment(crate::web_engine::start(&app.path().app_local_data_dir()?)?);
    let window = builder.build()?;
    #[cfg(windows)]
    window.with_webview(|webview| crate::web_engine::lock_down(&webview.controller()))?;

    paint(&window, &settings.theme());
    let place = Arc::new(Mutex::new(settings.place()));
    if let Some(place) = settings.place().filter(|place| can_reach(&window, place)) {
        window.set_size(PhysicalSize::new(place.width, place.height))?;
        window.set_position(PhysicalPosition::new(place.x, place.y))?;
        if place.maximised {
            window.maximize()?;
        }
    }
    let watched = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => remember(&watched, &mut place.lock().unwrap_or_else(PoisonError::into_inner)),
        WindowEvent::CloseRequested { .. } => {
            if let Some(place) = *place.lock().unwrap_or_else(PoisonError::into_inner) {
                watched.state::<Arc<Aether>>().settings.save_place(place);
            }
        }
        // Windows has switched between light and dark.
        WindowEvent::ThemeChanged(_) => paint(&watched, &watched.state::<Arc<Aether>>().settings.theme()),
        _ => {}
    });
    Ok(())
}

/// Keeps the size from before it was maximised, so that restoring it still works next time.
fn remember(window: &WebviewWindow, place: &mut Option<Place>) {
    if window.is_minimized().unwrap_or(true) || !window.is_visible().unwrap_or(false) {
        return;
    }
    if window.is_maximized().unwrap_or(false) {
        if let Some(place) = place {
            place.maximised = true;
        }
        return;
    }
    if let (Ok(at), Ok(size)) = (window.outer_position(), window.inner_size()) {
        *place = Some(Place { x: at.x, y: at.y, width: size.width, height: size.height, maximised: false });
    }
}

/// False if that part of the desktop has gone, such as when a second screen is unplugged.
fn can_reach(window: &WebviewWindow, place: &Place) -> bool {
    let (x, y) = (place.x.saturating_add_unsigned(place.width / 2), place.y);
    window.available_monitors().unwrap_or_default().iter().any(|screen| {
        let (at, size) = (screen.position(), screen.size());
        (at.x + GRIP..at.x.saturating_add_unsigned(size.width) - GRIP).contains(&x) && (at.y - 8..at.y.saturating_add_unsigned(size.height) - GRIP).contains(&y)
    })
}

/// Gives the window and its title bar the theme's colours. Before Windows 11, the bar can only be light or dark.
pub fn paint(window: &WebviewWindow, choice: &ThemeChoice) {
    let windows_is_dark = window.theme().is_ok_and(|theme| theme == tauri::Theme::Dark);
    let theme = theme_in_use(choice, windows_is_dark);
    let (r, g, b) = theme.bg;
    let _ = window.set_background_color(Some(Color(r, g, b, 255)));
    #[cfg(windows)]
    if let Ok(handle) = window.hwnd() {
        crate::web_engine::paint_title_bar(handle, theme);
    }
}

pub fn zoom(window: &WebviewWindow, percent: u32) {
    let _ = window.set_zoom(f64::from(percent) / 100.0);
}

/// For when Aether is opened a second time.
pub fn bring_forward(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Says why Aether can't open, because there is no window to say it in.
pub fn explain(words: &str) {
    #[cfg(windows)]
    crate::web_engine::message_box(words);
    #[cfg(not(windows))]
    eprintln!("{words}");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_on_its_own_page() {
        for good in ["http://tauri.localhost/", "tauri://localhost/index.html"] {
            assert!(is_own_page(&good.parse().unwrap()));
        }
        for bad in ["https://store.steampowered.com/", "http://tauri.localhost.example/", "file:///C:/a.html", "http://127.0.0.1:9999/", "javascript:alert(1)"] {
            assert!(!is_own_page(&bad.parse().unwrap()), "{bad}");
        }
    }
}
