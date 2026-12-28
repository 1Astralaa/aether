//! Looking at other programs from outside, while they run: how much a store's app has written, which window is its own,
//! which program a window belongs to, and which programs have one open.
//! The only thing this ever does to another program is close its window, as pressing its X would.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::library::Adapters;

/// How much a running program has written to files since it started.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Written {
    /// Windows' number for it. A different one means that it has been restarted.
    pub process: u32,
    /// When it started, as Windows counts time. Windows uses its numbers again, so the number alone isn't enough.
    pub started: u64,
    pub bytes: u64,
}

/// A running program.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Running {
    pub file: PathBuf,
    /// When it started, in milliseconds since 1970.
    pub started: Option<i64>,
}

/// A store app's main window, and the programs that could have opened it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoreWindow {
    pub title: &'static str,
    pub folder: PathBuf,
    pub programs: &'static [&'static str],
}

/// What can be done with another app's window.
pub trait Desktop: Send + Sync {
    /// Asks the window to close, the same as pressing its X. False if it isn't open.
    fn close(&self, window: &StoreWindow) -> bool;
}

/// A store that is still opening can show its window a little after the download starts. Any longer than this, and the
/// owner has probably opened it themselves.
const LOOK_FOR: Duration = Duration::from_secs(5);
const LOOK_EVERY: Duration = Duration::from_millis(500);

/// Sends a store's window to the tray once a download that was asked for in Aether has started.
pub struct Background {
    adapters: Adapters,
    desktop: Box<dyn Desktop>,
}

impl Background {
    pub fn new(adapters: Adapters, desktop: Box<dyn Desktop>) -> Self {
        Self { adapters, desktop }
    }

    /// Only call this once the download has started, because the store's question can be part of its window. It closes
    /// the window once, so it never fights the owner for it. False if there was nothing to close.
    pub fn send_to_tray(&self) -> bool {
        let windows: Vec<_> = self.adapters.iter().filter_map(|adapter| adapter.main_window()).collect();
        // Every window is asked, even after one has closed.
        windows.iter().filter(|window| self.desktop.close(window)).count() > 0
    }

    /// Keeps looking for a short while, for a window that hasn't appeared yet.
    pub fn keep_looking(self: Arc<Self>) {
        std::thread::spawn(move || {
            let started = Instant::now();
            while started.elapsed() < LOOK_FOR {
                std::thread::sleep(LOOK_EVERY);
                if self.send_to_tray() {
                    return;
                }
            }
        });
    }
}

/// The real desktop.
pub struct ThisDesktop;

#[cfg(windows)]
mod windows {
    use std::collections::BTreeSet;
    use std::os::windows::ffi::OsStringExt;

    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME, HANDLE, HWND, INVALID_HANDLE_VALUE, LPARAM, RECT};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS};
    use windows_sys::Win32::System::Threading::{GetProcessIoCounters, GetProcessTimes, IO_COUNTERS, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible, PostMessageW, WM_CLOSE};

    use super::*;
    use crate::stores::files::folder_key;

    /// Closes itself when it's finished with.
    struct Handle(HANDLE);

    impl Drop for Handle {
        fn drop(&mut self) {
            // SAFETY: only made below, from a handle that Windows has just given, and closed once.
            unsafe { CloseHandle(self.0) };
        }
    }

    /// Enough to ask a program about itself. It can't change or stop anything.
    fn look_at(process: u32) -> Option<Handle> {
        // SAFETY: this only takes numbers.
        let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process) };
        (!handle.is_null()).then_some(Handle(handle))
    }

    fn file_of(process: &Handle) -> Option<PathBuf> {
        let mut path = [0u16; 1024];
        let mut length = path.len() as u32;
        // SAFETY: the handle is open, and `length` is the size of `path`.
        let worked = unsafe { QueryFullProcessImageNameW(process.0, 0, path.as_mut_ptr(), &mut length) } != 0;
        worked.then(|| std::ffi::OsString::from_wide(&path[..length as usize]).into())
    }

    fn until_zero(text: &[u16]) -> String {
        String::from_utf16_lossy(text.split(|c| *c == 0).next().unwrap_or_default())
    }

    /// Every running program with this name.
    fn running(name: &str) -> Vec<u32> {
        // SAFETY: this only takes numbers.
        let list = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
        if list == INVALID_HANDLE_VALUE {
            return Vec::new();
        }
        let list = Handle(list);
        // SAFETY: it's made only of numbers, and all zeroes is a valid value for them.
        let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut found = Vec::new();
        // SAFETY: the list is open, and `entry` says how large it is.
        let mut more = unsafe { Process32FirstW(list.0, &mut entry) } != 0;
        while more {
            if until_zero(&entry.szExeFile).eq_ignore_ascii_case(name) {
                found.push(entry.th32ProcessID);
            }
            // SAFETY: as above.
            more = unsafe { Process32NextW(list.0, &mut entry) } != 0;
        }
        found
    }

    /// When a program started, in Windows' own count of time.
    fn started_at(process: &Handle) -> Option<u64> {
        let (mut started, mut ended, mut system, mut own) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
        // SAFETY: the handle is open, and Windows fills in the four times.
        let worked = unsafe { GetProcessTimes(process.0, &mut started, &mut ended, &mut system, &mut own) } != 0;
        worked.then(|| (u64::from(started.dwHighDateTime) << 32) | u64::from(started.dwLowDateTime))
    }

    pub fn written_by(file: &Path) -> Option<Written> {
        let wanted = folder_key(file.to_str()?);
        running(file.file_name()?.to_str()?).into_iter().find_map(|process| {
            let handle = look_at(process)?;
            if folder_key(file_of(&handle)?.to_str()?) != wanted {
                return None;
            }
            let mut counted = IO_COUNTERS::default();
            // SAFETY: the handle is open, and `counted` is what Windows expects.
            let worked = unsafe { GetProcessIoCounters(handle.0, &mut counted) } != 0;
            let started = started_at(&handle)?;
            worked.then_some(Written { process, started, bytes: counted.WriteTransferCount })
        })
    }

    /// From Windows' count of time, in tenths of a microsecond since 1601.
    fn since_1970(time: u64) -> Option<i64> {
        i64::try_from(time / 10_000).ok()?.checked_sub(11_644_473_600_000)
    }

    pub fn program(process: u32) -> Option<Running> {
        let handle = look_at(process)?;
        Some(Running { file: file_of(&handle)?, started: started_at(&handle).and_then(since_1970) })
    }

    /// The number of the program a window belongs to.
    fn owner_of(handle: HWND) -> u32 {
        let mut process = 0;
        // SAFETY: `process` is a number for Windows to fill in.
        unsafe { GetWindowThreadProcessId(handle, &mut process) };
        process
    }

    /// Some programs keep a window with no size, which nobody can see.
    fn has_size(handle: HWND) -> bool {
        let mut area = RECT::default();
        // SAFETY: Windows checks the window still exists, and fills in `area`.
        unsafe { GetWindowRect(handle, &mut area) != 0 && area.right > area.left && area.bottom > area.top }
    }

    fn belongs_to(handle: HWND, window: &StoreWindow) -> bool {
        let mut title = [0u16; 64];
        // SAFETY: Windows checks the window still exists, and is told how long `title` is.
        let length = unsafe { GetWindowTextW(handle, title.as_mut_ptr(), title.len() as i32) };
        if until_zero(&title[..usize::try_from(length).unwrap_or(0)]) != window.title {
            return false;
        }
        // Anything can call its window the same, so check whose it is.
        look_at(owner_of(handle)).and_then(|process| file_of(&process)).is_some_and(|file| {
            let named = file.file_name().and_then(|name| name.to_str()).is_some_and(|name| window.programs.iter().any(|program| name.eq_ignore_ascii_case(program)));
            let inside = file.to_str().zip(window.folder.to_str()).is_some_and(|(file, folder)| Path::new(&folder_key(file)).starts_with(folder_key(folder)));
            named && inside
        })
    }

    /// Every window that is open, minimised or not. One in the tray is hidden, so it doesn't count.
    fn every_window() -> Vec<HWND> {
        unsafe extern "system" fn add(handle: HWND, list: LPARAM) -> i32 {
            // SAFETY: `list` is the one given to `EnumWindows` below, which finishes before it goes away.
            let list = unsafe { &mut *(list as *mut Vec<HWND>) };
            // SAFETY: this only takes a window, and Windows checks it still exists.
            if unsafe { IsWindowVisible(handle) } != 0 {
                list.push(handle);
            }
            1
        }
        let mut found: Vec<HWND> = Vec::new();
        // SAFETY: `add` matches what Windows expects, and `found` outlives the call.
        unsafe { EnumWindows(Some(add), &raw mut found as LPARAM) };
        found
    }

    pub fn with_windows() -> Vec<Running> {
        let owners: BTreeSet<u32> = every_window().into_iter().filter(|handle| has_size(*handle)).map(owner_of).collect();
        owners.into_iter().filter_map(program).collect()
    }

    impl Desktop for ThisDesktop {
        fn close(&self, window: &StoreWindow) -> bool {
            let mut open = every_window();
            open.retain(|handle| belongs_to(*handle, window));
            for handle in &open {
                // SAFETY: this only takes a window and numbers, and doesn't wait for the other program.
                unsafe { PostMessageW(*handle, WM_CLOSE, 0, 0) };
            }
            !open.is_empty()
        }
    }
}

/// The program with this number. None if it has closed, or Windows won't say.
#[cfg(windows)]
pub fn program(process: u32) -> Option<Running> {
    windows::program(process)
}

#[cfg(not(windows))]
pub fn program(_process: u32) -> Option<Running> {
    None
}

/// Every program with a window open. This leaves out anything in the background, such as a game's crash reporter.
#[cfg(windows)]
pub fn with_windows() -> Vec<Running> {
    windows::with_windows()
}

#[cfg(not(windows))]
pub fn with_windows() -> Vec<Running> {
    Vec::new()
}

/// None if that program isn't running, or Windows won't say.
#[cfg(windows)]
pub fn written_by(file: &Path) -> Option<Written> {
    windows::written_by(file)
}

#[cfg(not(windows))]
pub fn written_by(_file: &Path) -> Option<Written> {
    None
}

#[cfg(not(windows))]
impl Desktop for ThisDesktop {
    fn close(&self, _window: &StoreWindow) -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst};

    use super::*;
    use crate::Result;
    use crate::shared::StoreId;
    use crate::stores::{StoreAdapter, StoreScan};

    struct Store;

    impl StoreAdapter for Store {
        fn id(&self) -> StoreId {
            StoreId::Steam
        }

        fn scan(&self) -> Result<StoreScan> {
            Ok(StoreScan::default())
        }

        fn main_window(&self) -> Option<StoreWindow> {
            Some(StoreWindow { title: "Store", folder: "/store".into(), programs: &["store.exe"] })
        }
    }

    #[derive(Default)]
    struct Screen {
        open: AtomicBool,
        closed: AtomicUsize,
    }

    impl Desktop for Arc<Screen> {
        fn close(&self, _window: &StoreWindow) -> bool {
            let open = self.open.swap(false, SeqCst);
            self.closed.fetch_add(open.into(), SeqCst);
            open
        }
    }

    #[test]
    fn sends_a_window_to_the_tray_even_if_it_appears_late_but_only_once() {
        let screen = Arc::new(Screen::default());
        let adapters: Vec<Arc<dyn StoreAdapter>> = vec![Arc::new(Store)];
        let background = Arc::new(Background::new(adapters.into(), Box::new(Arc::clone(&screen))));
        assert!(!background.send_to_tray(), "it hasn't appeared yet");
        Arc::clone(&background).keep_looking();
        screen.open.store(true, SeqCst);
        let started = Instant::now();
        while screen.closed.load(SeqCst) == 0 && started.elapsed() < LOOK_FOR {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert_eq!(screen.closed.load(SeqCst), 1);
        // The owner opens it themselves.
        screen.open.store(true, SeqCst);
        std::thread::sleep(2 * LOOK_EVERY);
        assert_eq!(screen.closed.load(SeqCst), 1);
    }

    #[cfg(windows)]
    #[test]
    fn counts_what_a_running_program_has_written() {
        let me = std::env::current_exe().unwrap();
        let before = written_by(&me).unwrap();
        let file = tempfile::NamedTempFile::new().unwrap();
        std::fs::write(file.path(), vec![1; 3_000_000]).unwrap();
        let after = written_by(&me).unwrap();
        assert_eq!((before.process, before.started), (after.process, after.started));
        assert!(before.started > 0);
        assert!(after.bytes - before.bytes >= 3_000_000);
        assert_eq!(written_by(&me.with_file_name("not-running.exe")), None);
    }

    #[cfg(windows)]
    #[test]
    fn says_which_program_a_number_is_and_when_it_started() {
        let me = program(std::process::id()).unwrap();
        assert_eq!(me.file, std::env::current_exe().unwrap());
        let age = crate::time::now() - me.started.unwrap();
        assert!((0..crate::time::HOUR).contains(&age), "{age}");
        assert_eq!(program(u32::MAX), None);
    }

    #[cfg(windows)]
    #[test]
    fn closes_only_the_window_that_matches() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DispatchMessageW, IsWindow, MSG, PM_REMOVE, PeekMessageW, WS_OVERLAPPEDWINDOW, WS_VISIBLE};

        const TITLE: &str = "Aether test window";
        let me = std::env::current_exe().unwrap();
        let program: &'static str = me.file_name().unwrap().to_str().unwrap().to_owned().leak();
        let mine = StoreWindow { title: TITLE, folder: me.parent().unwrap().to_owned(), programs: vec![program].leak() };
        let elsewhere = StoreWindow { folder: "C:\\Somewhere else".into(), ..mine.clone() };
        let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain([0]).collect() };
        let (kind, title) = (wide("STATIC"), wide(TITLE));
        let nothing = std::ptr::null_mut();
        assert!(!ThisDesktop.close(&mine));
        let has_window = || with_windows().iter().any(|program| program.file == me);
        assert!(!has_window());
        // SAFETY: both strings end with a zero and outlive the call. The rest are numbers, or allowed to be empty.
        let handle = unsafe { CreateWindowExW(0, kind.as_ptr(), title.as_ptr(), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 0, 0, 300, 200, nothing, nothing, nothing, nothing) };
        assert!(!handle.is_null());
        assert!(has_window());
        assert!(!ThisDesktop.close(&elsewhere));
        assert!(ThisDesktop.close(&mine));
        // SAFETY: this only takes a window.
        let is_there = || unsafe { IsWindow(handle) } != 0;
        let started = Instant::now();
        while is_there() && started.elapsed() < Duration::from_secs(5) {
            // SAFETY: it's made only of numbers and empty handles, and Windows fills it in.
            let mut message: MSG = unsafe { std::mem::zeroed() };
            // SAFETY: `message` outlives both calls.
            unsafe {
                while PeekMessageW(&mut message, nothing, 0, 0, PM_REMOVE) != 0 {
                    DispatchMessageW(&message);
                }
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(!is_there());
        assert!(!has_window());
    }
}
