//! The keys that open the overlay, and which window has the keyboard. Windows tells Aether when the keys are pressed.
//! Aether never listens to any others, and never puts anything into a game.

use crate::popup::Area;

/// The window the owner was using, whichever program it belongs to.
#[derive(Debug, Clone, Copy)]
pub struct Front {
    /// Windows' number for the window.
    window: isize,
    /// Windows' number for the program it belongs to.
    pub process: u32,
    pub area: Option<Area>,
}

#[cfg(windows)]
pub use self::windows_only::{Listener, give_keyboard, give_keyboard_back, in_front, is_in_front};

#[cfg(windows)]
mod windows_only {
    use std::sync::{Mutex, PoisonError, mpsc};
    use std::thread::JoinHandle;

    use aether_core::shared::Shortcut;
    use tauri::WebviewWindow;
    use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::Input::KeyboardAndMouse::{HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, RegisterHotKey, UnregisterHotKey, VIRTUAL_KEY, VK_F8, VK_HOME, VK_O};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, DispatchMessageW, GetForegroundWindow, GetMessageW, GetWindowRect, GetWindowThreadProcessId, IsIconic, LWA_ALPHA, MSG, PM_NOREMOVE, PeekMessageW, PostThreadMessageW, SW_HIDE,
        SW_RESTORE, SW_SHOW, SW_SHOWNA, SetForegroundWindow, SetLayeredWindowAttributes, ShowWindow, ShowWindowAsync, WM_APP, WM_HOTKEY, WM_QUIT, WS_EX_LAYERED, WS_EX_TOOLWINDOW, WS_POPUP,
    };
    use windows::core::w;

    use super::Front;
    use crate::popup::Area;

    /// Asks the listening thread to hide its own window, once another of Aether's has the keyboard.
    const LET_GO: u32 = WM_APP;
    /// Aether has one shortcut, so any number will do.
    const ID: i32 = 1;

    fn keys(shortcut: Shortcut) -> (HOT_KEY_MODIFIERS, VIRTUAL_KEY) {
        match shortcut {
            Shortcut::AltO => (MOD_ALT, VK_O),
            Shortcut::AltHome => (MOD_ALT, VK_HOME),
            Shortcut::ShiftF8 => (MOD_SHIFT, VK_F8),
            Shortcut::CtrlShiftO => (MOD_CONTROL | MOD_SHIFT, VK_O),
        }
    }

    /// Waits for the shortcut on a thread of its own.
    #[derive(Default)]
    pub struct Listener(Mutex<Option<Listening>>);

    struct Listening {
        thread: u32,
        running: JoinHandle<()>,
    }

    impl Listening {
        fn tell(&self, message: u32) {
            // SAFETY: this only takes numbers. If the thread has gone, nothing happens.
            let _ = unsafe { PostThreadMessageW(self.thread, message, WPARAM(0), LPARAM(0)) };
        }
    }

    impl Listener {
        /// Swaps to this shortcut, or to none. False if another program already has it. `may` and `pressed` get the window that
        /// was in front, and must not wait for anything. Nothing happens if `may` says no.
        pub fn listen(&self, shortcut: Option<Shortcut>, may: impl Fn(Option<Front>) -> bool + Send + 'static, pressed: impl Fn(Option<Front>) + Send + 'static) -> bool {
            let mut listening = self.0.lock().unwrap_or_else(PoisonError::into_inner);
            if let Some(old) = listening.take() {
                old.tell(WM_QUIT);
                let _ = old.running.join();
            }
            let Some(shortcut) = shortcut else { return true };
            let (done, started) = mpsc::channel();
            let running = std::thread::spawn(move || run(shortcut, &done, &may, &pressed));
            let Ok(Some(thread)) = started.recv() else { return false };
            *listening = Some(Listening { thread, running });
            true
        }

        /// Call this once the overlay has the keyboard, or has given up.
        pub fn let_go(&self) {
            // Never waits: if the shortcut is being changed, the listening thread may be what is asking, and its window is going anyway.
            if let Ok(listening) = self.0.try_lock()
                && let Some(listening) = &*listening
            {
                listening.tell(LET_GO);
            }
        }
    }

    /// Says which thread it is once it has the shortcut, or None if it can't have it.
    fn run(shortcut: Shortcut, done: &mpsc::Sender<Option<u32>>, may: &dyn Fn(Option<Front>) -> bool, pressed: &dyn Fn(Option<Front>)) {
        let mut message = MSG::default();
        let (with, key) = keys(shortcut);
        // SAFETY: the window and the shortcut both belong to this thread, which outlives them, and `message` outlives each call.
        unsafe {
            // Looking for a message is what makes Windows keep them for this thread.
            let _ = PeekMessageW(&mut message, None, 0, 0, PM_NOREMOVE);
            if RegisterHotKey(None, ID, with | MOD_NOREPEAT, u32::from(key.0)).is_err() {
                let _ = done.send(None);
                return;
            }
            let holder = keyboard_holder();
            let _ = done.send(Some(GetCurrentThreadId()));
            while GetMessageW(&mut message, None, 0, 0).0 > 0 {
                match message.message {
                    WM_HOTKEY => {
                        let front = in_front();
                        if !may(front) {
                            continue;
                        }
                        // Windows only lets a program come to the front straight after its shortcut, and the overlay takes
                        // longer than that to open. So this takes the keyboard first and passes it on.
                        if let Some(holder) = holder {
                            let _ = ShowWindow(holder, SW_SHOWNA);
                            let _ = SetForegroundWindow(holder);
                        }
                        pressed(front);
                    }
                    LET_GO if message.hwnd.is_invalid() => {
                        if let Some(holder) = holder {
                            let _ = ShowWindow(holder, SW_HIDE);
                        }
                    }
                    _ => {
                        DispatchMessageW(&message);
                    }
                }
            }
            let _ = UnregisterHotKey(None, ID);
            if let Some(holder) = holder {
                let _ = DestroyWindow(holder);
            }
        }
    }

    /// A window that can't be seen: one clear dot, off the edge of every screen. It starts hidden.
    fn keyboard_holder() -> Option<HWND> {
        // SAFETY: the names last as long as Aether does, and the rest are numbers or allowed to be empty.
        unsafe {
            let window = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_LAYERED, w!("STATIC"), w!("Aether"), WS_POPUP, -32000, -32000, 1, 1, None, None, None, None).ok()?;
            let _ = SetLayeredWindowAttributes(window, Default::default(), 0, LWA_ALPHA);
            Some(window)
        }
    }

    /// Nothing about the window is read apart from where it is and which program it belongs to.
    pub fn in_front() -> Option<Front> {
        let (mut place, mut process) = (RECT::default(), 0);
        // SAFETY: Windows checks the window still exists, and `place` and `process` outlive the calls.
        unsafe {
            let window = GetForegroundWindow();
            if window.is_invalid() {
                return None;
            }
            GetWindowThreadProcessId(window, Some(&mut process));
            let area = GetWindowRect(window, &mut place).is_ok().then_some(Area { left: place.left, top: place.top, right: place.right, bottom: place.bottom });
            Some(Front { window: window.0 as isize, process, area })
        }
    }

    /// Whether one of Aether's windows is in front. True if nothing is, which happens for a moment as Windows swaps.
    pub fn is_in_front(window: &WebviewWindow) -> bool {
        let front = in_front();
        front.is_none_or(|front| window.hwnd().is_ok_and(|own| own.0 as isize == front.window))
    }

    /// Shows one of Aether's windows and gives it the keyboard. Tauri's own way presses Alt to get there, which the game could see.
    pub fn give_keyboard(window: &WebviewWindow) {
        if let Ok(window) = window.hwnd() {
            // SAFETY: these only take a window, and Windows checks it still exists.
            unsafe {
                let _ = ShowWindow(window, SW_SHOW);
                let _ = SetForegroundWindow(window);
            }
        }
    }

    /// Goes back to the window the owner was using. A game in exclusive full screen shrinks to the taskbar when it loses
    /// the keyboard, so this also opens it again.
    pub fn give_keyboard_back(front: Front) {
        let window = HWND(front.window as *mut _);
        // SAFETY: these only take a window, Windows checks it still exists, and neither waits for the other program.
        unsafe {
            if IsIconic(window).as_bool() {
                let _ = ShowWindowAsync(window, SW_RESTORE);
            }
            let _ = SetForegroundWindow(window);
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn has_a_shortcut_until_it_is_turned_off_and_says_when_another_program_has_it() {
            let (first, second) = (Listener::default(), Listener::default());
            assert!(first.listen(Some(Shortcut::CtrlShiftO), |_| true, |_| {}));
            assert!(!second.listen(Some(Shortcut::CtrlShiftO), |_| true, |_| {}));
            assert!(second.listen(Some(Shortcut::ShiftF8), |_| true, |_| {}));
            // Choosing the same one again isn't a clash with itself.
            assert!(first.listen(Some(Shortcut::CtrlShiftO), |_| true, |_| {}));
            assert!(first.listen(None, |_| true, |_| {}));
            assert!(second.listen(Some(Shortcut::CtrlShiftO), |_| true, |_| {}));
            assert!(second.listen(None, |_| true, |_| {}));
        }
    }
}

/// Aether is only for Windows. This lets the rest be checked and tested elsewhere.
#[cfg(not(windows))]
mod elsewhere {
    use aether_core::shared::Shortcut;
    use tauri::WebviewWindow;

    use super::Front;

    #[derive(Default)]
    pub struct Listener;

    impl Listener {
        pub fn listen(&self, _shortcut: Option<Shortcut>, _may: impl Fn(Option<Front>) -> bool + Send + 'static, _pressed: impl Fn(Option<Front>) + Send + 'static) -> bool {
            true
        }

        pub fn let_go(&self) {}
    }

    pub fn in_front() -> Option<Front> {
        None
    }

    pub fn is_in_front(window: &WebviewWindow) -> bool {
        window.is_focused().unwrap_or(true)
    }

    pub fn give_keyboard(window: &WebviewWindow) {
        let _ = window.show();
        let _ = window.set_focus();
    }

    pub fn give_keyboard_back(front: Front) {
        let _ = front.window;
    }
}

#[cfg(not(windows))]
pub use self::elsewhere::{Listener, give_keyboard, give_keyboard_back, in_front, is_in_front};
