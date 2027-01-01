//! A store's own website, in a window of its own, for buying games. The owner allowed this on 26 December 2026.
//!
//! It is a small browser, kept apart from Aether: each store has its own engine and files, and its pages can't ask
//! Aether for anything. Aether opens it, shows which site it is on, and closes it. It never reads or fills in a page.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use aether_core::shared::StoreId;
use tauri::async_runtime::{Receiver, Sender, channel};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};

use crate::{Aether, window};

type Problem = Box<dyn std::error::Error>;

const PREFIX: &str = "store-";
/// Enough for a sign-in, a payment and a bank's check at once. A page that opens more is misbehaving.
const MOST_POPUPS: usize = 6;

/// The stores with a window open, and who wants to know when each one closes.
#[derive(Default)]
pub struct Open(Mutex<HashMap<StoreId, Vec<Sender<()>>>>);

impl Open {
    fn change<T>(&self, change: impl FnOnce(&mut HashMap<StoreId, Vec<Sender<()>>>) -> T) -> T {
        change(&mut self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }

    /// Finishes when the store's window closes. None if it isn't open.
    pub fn closed(&self, store: StoreId) -> Option<Receiver<()>> {
        self.change(|open| {
            let (waiting, closed) = channel(1);
            open.get_mut(&store)?.push(waiting);
            Some(closed)
        })
    }
}

pub fn is_store(label: &str) -> bool {
    label.starts_with(PREFIX)
}

fn label(store: StoreId) -> String {
    format!("{PREFIX}{}", store.id())
}

/// Any secure website, because paying can lead through a card company and the owner's bank. Never a file, a program or Aether itself.
fn may_visit(url: &Url) -> bool {
    match url.host_str() {
        Some(host) => url.scheme() == "https" && host != "localhost" && !host.ends_with(".localhost"),
        // A new window starts out empty.
        None => url.as_str() == "about:blank",
    }
}

/// There is no address bar, so the title says which site this really is.
fn title(store: StoreId, url: &Url) -> String {
    url.host_str().map_or_else(|| store.name().to_owned(), |site| format!("{}: {site}", store.name()))
}

/// Where the stores' windows keep their sign-ins, apart from everything of Aether's.
fn folder(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_local_data_dir()?.join("store-windows"))
}

/// Opens a store's page, or shows it in that store's window if there is one. Only call it from the thread that draws the windows.
pub fn open(app: &AppHandle, store: StoreId, page: &Url) -> Result<(), Problem> {
    if let Some(window) = app.get_webview_window(&label(store)) {
        window.navigate(page.clone())?;
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        return Ok(());
    }
    let files = folder(app)?.join(store.id());
    std::fs::create_dir_all(&files)?;
    let builder = plain(app, store, label(store), page.clone()).inner_size(1120.0, 820.0).min_inner_size(480.0, 400.0).center();
    #[cfg(windows)]
    let builder = builder.with_environment(crate::web_engine::start_for_store(&files)?);
    #[cfg(not(windows))]
    let builder = builder.data_directory(files);
    let popups = app.clone();
    let window = builder
        .on_new_window(move |url, features| {
            static NEXT: AtomicUsize = AtomicUsize::new(1);
            let open = popups.webview_windows().keys().filter(|name| name.starts_with(&popup_label(store, ""))).count();
            if !may_visit(&url) || open >= MOST_POPUPS || !online(&popups) {
                return NewWindowResponse::Deny;
            }
            let name = popup_label(store, &NEXT.fetch_add(1, Ordering::Relaxed).to_string());
            let empty = Url::parse("about:blank").expect("a real address");
            // It shares the engine of the window that asked for it, so a payment can report back.
            let builder = plain(&popups, store, name, empty).inner_size(640.0, 760.0).window_features(features).on_new_window(|_, _| NewWindowResponse::Deny);
            match builder.build().map_err(Problem::from).and_then(|window| finish(&popups, window)) {
                Ok(window) => NewWindowResponse::Create { window },
                Err(_) => NewWindowResponse::Deny,
            }
        })
        .build()?;
    app.state::<Open>().change(|open| open.insert(store, Vec::new()));
    let watched = app.clone();
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            // Anyone waiting hears about it as their sender is dropped.
            watched.state::<Open>().change(|open| open.remove(&store));
            close(&watched, &popup_label(store, ""));
        }
    });
    finish(app, window)?;
    Ok(())
}

fn popup_label(store: StoreId, number: &str) -> String {
    format!("{}-popup-{number}", label(store))
}

fn online(app: &AppHandle) -> bool {
    app.state::<Arc<Aether>>().gate.online()
}

/// What every window of a store's has in common. It stays hidden until `finish`.
fn plain(app: &AppHandle, store: StoreId, label: String, page: Url) -> WebviewWindowBuilder<'_, Wry, AppHandle> {
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::External(page.clone()));
    builder
        .title(title(store, &page))
        .visible(false)
        .prevent_overflow()
        .general_autofill_enabled(false)
        .disable_drag_drop_handler()
        .on_navigation(may_visit)
        .on_download(|_, _| false)
        .on_page_load(move |window, load| {
            let _ = window.set_title(&title(store, load.url()));
        })
}

/// Shows the window, or closes it again if Aether went Offline while it was opening.
fn finish(app: &AppHandle, window: WebviewWindow) -> Result<WebviewWindow, Problem> {
    if !online(app) {
        window.destroy()?;
        return Err("Aether is Offline.".into());
    }
    let dark = window.theme().is_ok_and(|theme| theme == tauri::Theme::Dark);
    window::paint_title_bar(&window, &app.state::<Arc<Aether>>().settings.theme_today(dark));
    #[cfg(windows)]
    {
        let closing = window.clone();
        window.with_webview(move |webview| {
            crate::web_engine::restrict_store(&webview.controller(), move || {
                let _ = closing.close();
            });
        })?;
    }
    // Only now, because pressing Close while the engine was still starting could do nothing.
    window.show()?;
    Ok(window)
}

fn close(app: &AppHandle, prefix: &str) {
    for (name, window) in app.webview_windows() {
        if name.starts_with(prefix) {
            // A page can't ask to stay open, as it could if this were only `close`.
            let _ = window.destroy();
        }
    }
}

/// Closes every store's window, which stops everything they were loading.
pub fn close_all(app: &AppHandle) {
    close(app, PREFIX);
}

/// Closes the windows and deletes everything they saved, which signs the owner out. False if some of it is still there.
pub fn forget(app: &AppHandle) -> bool {
    close_all(app);
    let Ok(folder) = folder(app) else { return false };
    // The engine takes a moment to let go of its files.
    for _ in 0..40 {
        match std::fs::remove_dir_all(&folder) {
            Ok(()) => return true,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return true,
            Err(_) => std::thread::sleep(Duration::from_millis(250)),
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn visits_secure_websites_and_nothing_else() {
        for good in ["https://store.steampowered.com/app/11/", "https://bank.example/check", "about:blank"] {
            assert!(may_visit(&good.parse().unwrap()), "{good}");
        }
        for bad in [
            "http://store.steampowered.com/",
            "http://tauri.localhost/",
            "https://tauri.localhost/",
            "https://localhost/",
            "steam://run/11",
            "file:///C:/a.html",
            "about:srcdoc",
            "data:text/html,a",
            "javascript:alert(1)",
        ] {
            assert!(!may_visit(&bad.parse().unwrap()), "{bad}");
        }
    }

    #[test]
    fn says_which_site_it_is_really_on() {
        let on = |url: &str| title(StoreId::Steam, &url.parse().unwrap());
        assert_eq!(on("https://store.steampowered.com/app/11/"), "Steam: store.steampowered.com");
        assert_eq!(on("https://store.steampowered.com@evil.example/"), "Steam: evil.example");
        assert_eq!(on("about:blank"), "Steam");
    }

    #[test]
    fn tells_a_stores_window_from_aethers() {
        assert!(is_store(&label(StoreId::Gog)) && is_store(&popup_label(StoreId::Gog, "1")));
        assert!(!is_store("main") && !is_store("update"));
    }
}
