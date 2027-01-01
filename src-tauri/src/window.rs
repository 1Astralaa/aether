//! The window itself: its size, its colours and its Windows title bar.

use std::sync::{Arc, Mutex, PoisonError};

use aether_core::settings::{Place, Settings};
use aether_core::themes::Theme;
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Url, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};

use crate::Aether;
use crate::tray::Tray;

const LABEL: &str = "main";
/// The small window that shows an update.
const UPDATE: &str = "update";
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

/// A window that can only show Aether's own page. It stays hidden until the page is ready. Files can only be dropped on the main one:
/// the others turn that off, because Tauri reaches into the engine's own windows to listen for them.
pub fn locked<'a>(app: &'a AppHandle, label: &str, page: &str) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    WebviewWindowBuilder::new(app, label, WebviewUrl::App(page.into()))
        .center()
        .visible(false)
        .browser_accelerator_keys(false)
        .general_autofill_enabled(false)
        .on_navigation(is_own_page)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
}

pub fn build(app: &AppHandle, builder: WebviewWindowBuilder<Wry, AppHandle>) -> Result<WebviewWindow, Box<dyn std::error::Error>> {
    #[cfg(windows)]
    let builder = builder.with_environment(crate::web_engine::start(&app.path().app_local_data_dir()?)?);
    #[cfg(not(windows))]
    let _ = app;
    let window = builder.build()?;
    #[cfg(windows)]
    window.with_webview(|webview| crate::web_engine::lock_down(&webview.controller()))?;
    Ok(window)
}

/// Shows how an update is going. Closing it stops the update.
pub fn open_update(app: &AppHandle, settings: &Settings) -> Result<(), Box<dyn std::error::Error>> {
    let builder = locked(app, UPDATE, "index.html#update").disable_drag_drop_handler().title("Updating Aether").inner_size(400.0, 260.0).resizable(false).maximizable(false).on_page_load(|window, load| {
        if load.event() == PageLoadEvent::Finished {
            let _ = window.show();
            let _ = window.set_focus();
        }
    });
    paint(&build(app, builder)?, settings);
    Ok(())
}

/// Swaps the whole of Aether for the small update window, or back again. The new one opens first, because Aether
/// closes with its last window.
pub fn swap(app: &AppHandle, to_update: bool) -> Result<(), Box<dyn std::error::Error>> {
    let aether = Arc::clone(app.state::<Arc<Aether>>().inner());
    let old = if to_update { LABEL } else { UPDATE };
    if to_update { open_update(app, &aether.settings) } else { open(app, &aether.settings) }?;
    if let Some(window) = app.get_webview_window(old) {
        window.close()?;
    }
    Ok(())
}

pub fn open(app: &AppHandle, settings: &Settings) -> Result<(), Box<dyn std::error::Error>> {
    let zoomed = settings.zoom();
    let version = app.package_info().version.clone();
    let builder = locked(app, LABEL, "index.html")
        .title(format!("Aether v{}.{}", version.major, version.minor))
        .inner_size(1440.0, 900.0)
        .min_inner_size(720.0, 480.0)
        .prevent_overflow()
        .on_page_load(move |window, load| {
            // Shown once it has something to show, so it never flashes white.
            if load.event() == PageLoadEvent::Finished {
                zoom(&window, zoomed);
                let _ = window.show();
            }
        });
    let window = build(app, builder)?;

    paint(&window, settings);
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
        WindowEvent::CloseRequested { api, .. } => {
            if let Some(place) = *place.lock().unwrap_or_else(PoisonError::into_inner) {
                watched.state::<Arc<Aether>>().settings.save_place(place);
            }
            let app = watched.app_handle();
            // The update window takes this one's place, so then it really closes.
            if app.state::<Tray>().keeps_open() && app.get_webview_window(UPDATE).is_none() && watched.hide().is_ok() {
                api.prevent_close();
                rest(&watched, true);
            }
        }
        // Aether closes with its last window, so no other can be left behind.
        WindowEvent::Destroyed => {
            crate::store_window::close_all(watched.app_handle());
            crate::popup::close_all(watched.app_handle());
            crate::overlay::close_all(watched.app_handle());
        }
        WindowEvent::DragDrop(event) => crate::file_picker::dragged(watched.app_handle(), event),
        // Windows has switched between light and dark.
        WindowEvent::ThemeChanged(_) => paint(&watched, &watched.state::<Arc<Aether>>().settings),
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
pub fn paint(window: &WebviewWindow, settings: &Settings) {
    let windows_is_dark = window.theme().is_ok_and(|theme| theme == tauri::Theme::Dark);
    let theme = settings.theme_today(windows_is_dark);
    let (r, g, b) = theme.bg;
    let _ = window.set_background_color(Some(Color(r, g, b, 255)));
    paint_title_bar(window, &theme);
}

/// Only the title bar, for a window whose page isn't Aether's.
pub fn paint_title_bar(window: &WebviewWindow, theme: &Theme) {
    #[cfg(not(windows))]
    let _ = (window, theme);
    #[cfg(windows)]
    if let Ok(handle) = window.hwnd() {
        crate::web_engine::paint_title_bar(handle, theme);
    }
}

pub fn zoom(window: &WebviewWindow, percent: u32) {
    let _ = window.set_zoom(f64::from(percent) / 100.0);
}

/// Whether Aether's main window is there, minimised or not.
pub fn is_open(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).is_some()
}

/// Whether Aether's main window is there, but only as an icon in the tray.
pub fn is_hidden(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).is_some_and(|window| !window.is_visible().unwrap_or(true))
}

/// Closes the main window. False if there isn't one.
pub fn close(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).is_some_and(|window| window.close().is_ok())
}

/// Tells the page that nobody can see it, so that it stops moving and uses less memory, or that somebody can again.
fn rest(window: &WebviewWindow, resting: bool) {
    let page: &Webview = window.as_ref();
    let _ = if resting { page.hide() } else { page.show() };
    #[cfg(windows)]
    let _ = window.with_webview(move |webview| crate::web_engine::use_less_memory(&webview.controller(), resting));
}

/// For when Aether is opened from the tray or a second time, or a store has finished asking about a download.
pub fn bring_forward(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL).or_else(|| app.get_webview_window(UPDATE)) {
        if !window.is_visible().unwrap_or(true) {
            rest(&window, false);
            let _ = window.show();
        }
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
