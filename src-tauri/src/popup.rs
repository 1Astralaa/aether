//! The pop-up in the corner of the screen when an achievement unlocks, a game on the wishlist costs less or Epic gives one away.
//! It is a small window of Aether's own, in front of the game and never part of it. It can't be clicked or take the keyboard, so the game carries on underneath.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use aether_core::shared::Popup;
use aether_core::unlocks::Unlocks;
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent};

use crate::shortcut::in_front;
use crate::{Aether, window};

const PREFIX: &str = "popup-";
/// Before any zoom. The page leaves a gap around the pop-up inside this.
const SIZE: (f64, f64) = (400.0, 132.0);
const LOOK_EVERY: Duration = Duration::from_secs(1);

/// The pop-ups still to show, one after another in the same window.
#[derive(Default)]
pub struct Popups(Mutex<Queue>);

#[derive(Default)]
struct Queue {
    waiting: VecDeque<Popup>,
    /// The window showing them, if there is one.
    window: Option<String>,
}

impl Popups {
    fn queue(&self) -> MutexGuard<'_, Queue> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Forgets a window that has gone, and what it hadn't shown.
    fn gone(&self, label: &str) {
        let mut queue = self.queue();
        if queue.window.as_deref() == Some(label) {
            *queue = Queue::default();
        }
    }
}

/// Watches for achievements for as long as Aether is open.
pub fn watch(app: &AppHandle, unlocks: Unlocks) {
    let app = app.clone();
    std::thread::spawn(move || {
        loop {
            let popups = unlocks.look();
            if !popups.is_empty() && app.state::<Arc<Aether>>().settings.popups().show {
                add(&app, popups);
            }
            std::thread::sleep(LOOK_EVERY);
        }
    });
}

/// Shows these after any that are already waiting.
pub fn add(app: &AppHandle, popups: Vec<Popup>) {
    static NEXT: AtomicUsize = AtomicUsize::new(1);
    let state = app.state::<Popups>();
    let mut queue = state.queue();
    queue.waiting.extend(popups);
    if queue.window.is_some() {
        return;
    }
    let label = format!("{PREFIX}{}", NEXT.fetch_add(1, Ordering::Relaxed));
    queue.window = Some(label.clone());
    drop(queue);
    let handle = app.clone();
    // Windows can only be opened from the thread that draws them.
    let asked = app.run_on_main_thread({
        let label = label.clone();
        move || {
            if open(&handle, &label).is_err() {
                handle.state::<Popups>().gone(&label);
            }
        }
    });
    if asked.is_err() {
        state.gone(&label);
    }
}

/// The next one for this window to show, with its sound. Closes the window if there are no more.
pub fn next(popups: &Popups, aether: &Aether, window: &WebviewWindow) -> Option<Popup> {
    let mut queue = popups.queue();
    if queue.window.as_deref() != Some(window.label()) {
        return None;
    }
    let Some(popup) = queue.waiting.pop_front() else {
        queue.window = None;
        let _ = window.destroy();
        return None;
    };
    drop(queue);
    // Shown only now that it has something to show.
    show(window);
    if aether.settings.popups().sound {
        play_sound(aether);
    }
    Some(popup)
}

pub fn close_all(app: &AppHandle) {
    for (name, window) in app.webview_windows() {
        if name.starts_with(PREFIX) {
            let _ = window.destroy();
        }
    }
}

/// It stays hidden until its page asks for something to show.
fn open(app: &AppHandle, label: &str) -> Result<(), Box<dyn std::error::Error>> {
    // Aether closes with its last window, so a pop-up must never be the last.
    if !window::is_open(app) {
        return Err("Aether is closing.".into());
    }
    let builder = window::locked(app, label, "index.html#popup")
        .disable_drag_drop_handler()
        .title("Aether pop-up")
        .inner_size(SIZE.0, SIZE.1)
        .decorations(false)
        .shadow(false)
        .transparent(true)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false);
    let window = window::build(app, builder)?;
    let gone = app.clone();
    let name = label.to_owned();
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            gone.state::<Popups>().gone(&name);
        }
    });
    window.set_ignore_cursor_events(true)?;
    let zoom = app.state::<Arc<Aether>>().settings.zoom();
    window::zoom(&window, zoom);
    if let Some((screen, area)) = place(app) {
        let scale = screen.scale_factor() * f64::from(zoom) / 100.0;
        let size = PhysicalSize::new((SIZE.0 * scale) as u32, (SIZE.1 * scale) as u32);
        let corner = area.corner(size);
        // Moved first, because a screen with a different scale changes the size.
        window.set_position(corner)?;
        window.set_size(size)?;
        window.set_position(corner)?;
    }
    Ok(())
}

/// Part of the desktop, in the screen's own dots.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Area {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Area {
    fn new(at: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Self {
        Self { left: at.x, top: at.y, right: at.x.saturating_add_unsigned(size.width), bottom: at.y.saturating_add_unsigned(size.height) }
    }

    fn covers(&self, other: &Self) -> bool {
        self.left <= other.left && self.top <= other.top && self.right >= other.right && self.bottom >= other.bottom
    }

    /// Where something this big goes to be in the bottom right.
    fn corner(&self, size: PhysicalSize<u32>) -> PhysicalPosition<i32> {
        PhysicalPosition::new(self.right.saturating_sub_unsigned(size.width), self.bottom.saturating_sub_unsigned(size.height))
    }
}

/// The screen with the game on it, and the part of it to use. A game that fills the screen hides the taskbar, so there
/// is no need to stay above it.
fn place(app: &AppHandle) -> Option<(Monitor, Area)> {
    let front = in_front().and_then(|front| front.area);
    let screen = screen_with(app, front)?;
    let whole = Area::new(*screen.position(), *screen.size());
    let above_taskbar = Area::new(screen.work_area().position, screen.work_area().size);
    let area = if front.is_some_and(|front| front.covers(&whole)) { whole } else { above_taskbar };
    Some((screen, area))
}

/// The screen that most of this is on, or the main one.
pub fn screen_with(app: &AppHandle, area: Option<Area>) -> Option<Monitor> {
    let middle = |area: Area| (f64::midpoint(area.left.into(), area.right.into()), f64::midpoint(area.top.into(), area.bottom.into()));
    area.map(middle).and_then(|(x, y)| app.monitor_from_point(x, y).ok()?).or_else(|| app.primary_monitor().ok()?)
}

/// Tauri's own `show` also makes a window active, even one that asked not to be, which would interrupt the game.
#[cfg(windows)]
fn show(window: &WebviewWindow) {
    if let Ok(handle) = window.hwnd() {
        crate::web_engine::show_quietly(handle);
    }
}

#[cfg(not(windows))]
fn show(window: &WebviewWindow) {
    let _ = window.show();
}

/// Plays the chosen sound, at the volume Windows has for Aether.
#[cfg(windows)]
pub fn play_sound(aether: &Aether) {
    crate::web_engine::play_sound(aether.sounds.chosen());
}

#[cfg(not(windows))]
pub fn play_sound(_: &Aether) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sits_in_the_corner_of_the_right_screen() {
        // A second screen, to the left of the main one and higher up.
        let screen = Area::new(PhysicalPosition::new(-1920, -200), PhysicalSize::new(1920, 1080));
        assert_eq!(screen.corner(PhysicalSize::new(400, 132)), PhysicalPosition::new(-400, 748));
    }

    #[test]
    fn tells_a_game_that_fills_the_screen_from_a_window() {
        let screen = Area::new(PhysicalPosition::new(0, 0), PhysicalSize::new(1920, 1080));
        assert!(screen.covers(&screen));
        // A maximised window goes a little past the edges, but stops at the taskbar.
        assert!(!Area { left: -8, top: -8, right: 1928, bottom: 1040 }.covers(&screen));
    }

    #[test]
    fn forgets_only_its_own_window() {
        let popups = Popups::default();
        popups.queue().window = Some("popup-2".into());
        popups.gone("popup-1");
        assert!(popups.queue().window.is_some());
        popups.gone("popup-2");
        assert!(popups.queue().window.is_none());
    }
}
