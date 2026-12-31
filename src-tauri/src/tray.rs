//! Aether's icon by the clock. While it's there, closing Aether's window only hides it, so that games are still timed and
//! pop-ups still show. The icon opens the window again, and its menu can quit Aether completely.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use aether_core::programs;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::{Aether, install_update, store_window, window};

const ID: &str = "aether";
const OPEN: &str = "open";
const QUIT: &str = "quit";

#[derive(Default)]
pub struct Tray {
    /// Whether the icon is there. Without it, a hidden window would be hard to get back.
    shown: AtomicBool,
    /// Whether the owner has asked to quit.
    quitting: AtomicBool,
}

impl Tray {
    /// Whether closing the window only hides it.
    pub fn keeps_open(&self) -> bool {
        self.shown.load(Ordering::Relaxed) && !self.quitting.load(Ordering::Relaxed)
    }
}

/// Shows or removes the icon. False if it couldn't. Only call it from the thread that draws the windows.
pub fn show(app: &AppHandle, on: bool) -> bool {
    let done = match app.tray_by_id(ID) {
        Some(icon) => icon.set_visible(on).is_ok(),
        None => !on || build(app).is_ok(),
    };
    app.state::<Tray>().shown.store(on && done, Ordering::Relaxed);
    done
}

fn build(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, OPEN, "Open Aether", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, QUIT, "Quit Aether", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &PredefinedMenuItem::separator(app)?, &quit])?;
    let mut icon = TrayIconBuilder::with_id(ID)
        .tooltip("Aether")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, chosen| match chosen.id().as_ref() {
            OPEN => reopen(app),
            QUIT => quit_now(app),
            _ => {}
        })
        .on_tray_icon_event(|icon, event| {
            if matches!(event, TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. }) {
                reopen(icon.app_handle());
            }
        });
    if let Some(picture) = picture(app) {
        icon = icon.icon(picture);
    }
    icon.build(app)?;
    Ok(())
}

/// The logo drawn for the size Windows uses here, because shrinking a bigger one blurs it.
#[cfg(windows)]
fn picture(app: &AppHandle) -> Option<Image<'static>> {
    let size = crate::web_engine::small_icon_size();
    Image::from_icon_resource(tauri::utils::platform::WINDOWS_APP_ICON_RESOURCE_ID, size, size).ok().or_else(|| app.default_window_icon().cloned().map(Image::to_owned))
}

#[cfg(not(windows))]
fn picture(app: &AppHandle) -> Option<Image<'static>> {
    app.default_window_icon().cloned().map(Image::to_owned)
}

/// Opens Aether from its icon, or because it was started again. If its window was hidden, this counts as Aether opening,
/// so an update the owner wants installed first goes first.
pub fn reopen(app: &AppHandle) {
    let aether = Arc::clone(app.state::<Arc<Aether>>().inner());
    if !window::is_hidden(app) || !aether.updates.should_start_now() {
        return window::bring_forward(app);
    }
    let app = app.clone();
    // Looking for open games takes a moment.
    std::thread::spawn(move || {
        // An update restarts Aether, which would lose track of a game or close a purchase.
        let busy = app.webview_windows().keys().any(|name| store_window::is_store(name)) || !aether.library.running(&programs::with_windows()).is_empty();
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if !busy && window::swap(&handle, true).is_ok() {
                install_update(&handle);
            } else {
                window::bring_forward(&handle);
            }
        });
    });
}

fn quit_now(app: &AppHandle) {
    app.state::<Tray>().quitting.store(true, Ordering::Relaxed);
    // Closing the window saves where it was. Aether closes with it.
    if !window::close(app) {
        app.exit(0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_aether_open_only_while_its_icon_is_there_and_the_owner_hasnt_quit() {
        let tray = Tray::default();
        assert!(!tray.keeps_open());
        tray.shown.store(true, Ordering::Relaxed);
        assert!(tray.keeps_open());
        tray.quitting.store(true, Ordering::Relaxed);
        assert!(!tray.keeps_open());
    }
}
