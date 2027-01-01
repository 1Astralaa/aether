//! The overlay the owner can open over a game with a shortcut. It is a see-through window of Aether's own, in front of
//! the game and never part of it. It has the keyboard and mouse while it's open, then gives them back.

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use aether_core::programs;
use aether_core::shared::{ActionResult, GameInFront, OverlayChoice, OverlayState, OverlayView};
use aether_core::time;
use tauri::{AppHandle, Manager, WebviewWindow, WindowEvent};

use crate::shortcut::{self, Front, Listener};
use crate::{Aether, popup, window};

const PREFIX: &str = "overlay-";
/// The keyboard passes between parts of one window as it opens, so this waits for it to settle.
const SETTLE: Duration = Duration::from_millis(200);

#[derive(Default)]
pub struct Overlay {
    open: Mutex<Option<Open>>,
    shortcut: Listener,
    /// Whether another program has the shortcut.
    taken: AtomicBool,
    /// Whether a Riot game is open, which the overlay keeps away from.
    away: AtomicBool,
}

struct Open {
    /// The name of its window.
    label: String,
    /// What the owner was using before.
    front: Option<Front>,
}

/// Where to go as the overlay closes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Then {
    /// Back to the game.
    Back,
    Aether,
    /// The owner has already gone somewhere else.
    Nowhere,
}

impl Overlay {
    fn open(&self) -> MutexGuard<'_, Option<Open>> {
        self.open.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Takes the overlay with this name, or whichever is open if that is None.
    fn take(&self, label: Option<&str>) -> Option<Open> {
        self.open().take_if(|open| label.is_none_or(|label| open.label == label))
    }

    fn is_open(&self, label: &str) -> bool {
        self.open().as_ref().is_some_and(|open| open.label == label)
    }

    pub fn state(&self, choice: OverlayChoice) -> OverlayState {
        OverlayState { choice, taken: choice.show && self.taken.load(Ordering::Relaxed) }
    }
}

/// Starts or stops waiting for the shortcut, to match what the owner chose.
pub fn listen(app: &AppHandle, choice: OverlayChoice) -> ActionResult {
    let overlay = app.state::<Overlay>();
    let (handle, asked) = (app.clone(), app.clone());
    let wanted = choice.show && !overlay.away.load(Ordering::Relaxed);
    let works = overlay.shortcut.listen(wanted.then_some(choice.shortcut), move |front| may_cover(&asked, front), move |front| toggle(&handle, front));
    overlay.taken.store(!works, Ordering::Relaxed);
    if works { ActionResult::worked("") } else { ActionResult::failed("Another program is already using that shortcut. Choose a different one.") }
}

/// Gives up the shortcut while a Riot game is open and closes the overlay, then takes it back once the game has closed.
pub fn keep_away(app: &AppHandle, away: bool) {
    let overlay = app.state::<Overlay>();
    if overlay.away.swap(away, Ordering::Relaxed) != away {
        if away {
            close_all(app);
        }
        listen(app, app.state::<Arc<Aether>>().settings.overlay());
    }
}

/// Checked again as the shortcut is pressed, because a game may have only just opened.
fn may_cover(app: &AppHandle, front: Option<Front>) -> bool {
    let program = front.and_then(|front| programs::program(front.process));
    !app.state::<Overlay>().away.load(Ordering::Relaxed) && !app.state::<Arc<Aether>>().library.keeps_overlay_away(program.as_slice())
}

/// Opens the overlay as the shortcut would. False if it has to stay closed.
pub fn show(app: &AppHandle) -> bool {
    let front = shortcut::in_front();
    let may = may_cover(app, front);
    if may {
        toggle(app, front);
    }
    may
}

/// Opens the overlay in front of `front`, or closes it if it's open.
fn toggle(app: &AppHandle, front: Option<Front>) {
    static NEXT: AtomicUsize = AtomicUsize::new(1);
    let overlay = app.state::<Overlay>();
    let label = {
        let mut open = overlay.open();
        if let Some(old) = open.take() {
            drop(open);
            return leave(app, old, Then::Back);
        }
        let label = format!("{PREFIX}{}", NEXT.fetch_add(1, Ordering::Relaxed));
        *open = Some(Open { label: label.clone(), front });
        label
    };
    // Windows can only be opened from the thread that draws them.
    let asked = app.run_on_main_thread({
        let (app, label) = (app.clone(), label.clone());
        move || {
            if build(&app, &label, front).is_err() {
                close(&app, &label, Then::Back);
            }
        }
    });
    if asked.is_err() {
        close(app, &label, Then::Back);
    }
}

/// Closes the overlay with this name, if it's still the one that is open.
pub fn close(app: &AppHandle, label: &str, then: Then) {
    if let Some(open) = app.state::<Overlay>().take(Some(label)) {
        leave(app, open, then);
    }
}

/// For when Aether closes.
pub fn close_all(app: &AppHandle) {
    if let Some(open) = app.state::<Overlay>().take(None) {
        leave(app, open, Then::Back);
    }
}

fn leave(app: &AppHandle, open: Open, then: Then) {
    // Before the window goes, because only the program in front can choose what comes next.
    match then {
        Then::Back => {
            if let Some(front) = open.front {
                shortcut::give_keyboard_back(front);
            }
        }
        Then::Aether => window::bring_forward(app),
        Then::Nowhere => {}
    }
    app.state::<Overlay>().shortcut.let_go();
    if let Some(window) = app.get_webview_window(&open.label) {
        let _ = window.destroy();
    }
}

/// It stays hidden until its page asks what to show.
fn build(app: &AppHandle, label: &str, front: Option<Front>) -> Result<(), Box<dyn std::error::Error>> {
    // Aether closes with its last window, so the overlay must never be the last.
    if !window::is_open(app) {
        return Err("Aether is closing.".into());
    }
    let builder = window::locked(app, label, "index.html#overlay")
        .disable_drag_drop_handler()
        .title("Aether overlay")
        .decorations(false)
        .shadow(false)
        .transparent(true)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false);
    let window = window::build(app, builder)?;
    let (watched, name) = (window.clone(), label.to_owned());
    window.on_window_event(move |event| match event {
        // The owner has pressed Alt and Tab, or something else has come forward.
        WindowEvent::Focused(false) => {
            let (window, name) = (watched.clone(), name.clone());
            std::thread::spawn(move || {
                std::thread::sleep(SETTLE);
                if !shortcut::is_in_front(&window) {
                    close(window.app_handle(), &name, Then::Nowhere);
                }
            });
        }
        // Windows closed it, such as with Alt and F4.
        WindowEvent::Destroyed => close(watched.app_handle(), &name, Then::Back),
        _ => {}
    });
    window::zoom(&window, app.state::<Arc<Aether>>().settings.zoom());
    if let Some(screen) = popup::screen_with(app, front.and_then(|front| front.area)) {
        // Moved first, because a screen with a different scale changes the size.
        window.set_position(*screen.position())?;
        window.set_size(*screen.size())?;
        window.set_position(*screen.position())?;
    }
    // The shortcut may have been pressed again while it opened.
    if !app.state::<Overlay>().is_open(label) {
        let _ = window.destroy();
    }
    Ok(())
}

/// What the overlay's own window shows. None if it isn't open any more.
pub fn view(app: &AppHandle, aether: &Aether, label: &str) -> Option<OverlayView> {
    let front = {
        let open = app.state::<Overlay>();
        let open = open.open();
        open.as_ref().filter(|open| open.label == label)?.front
    };
    let game = front.and_then(|front| programs::program(front.process)).and_then(|program| {
        let game = aether.library.game_with(&program.file)?;
        Some(GameInFront { name: game.name, cover: game.cover, since: program.started.and_then(time::iso) })
    });
    Some(OverlayView { shortcut: aether.settings.overlay().shortcut, game })
}

/// Shows the overlay, once its page has something in it.
pub fn appear(app: &AppHandle, window: &WebviewWindow) {
    let overlay = app.state::<Overlay>();
    if overlay.is_open(window.label()) {
        shortcut::give_keyboard(window);
        overlay.shortcut.let_go();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closes_only_the_overlay_that_was_asked_for() {
        let overlay = Overlay::default();
        *overlay.open() = Some(Open { label: "overlay-2".into(), front: None });
        assert!(overlay.take(Some("overlay-1")).is_none());
        assert!(overlay.is_open("overlay-2"));
        assert!(overlay.take(Some("overlay-2")).is_some());
        assert!(overlay.take(None).is_none());
    }
}
