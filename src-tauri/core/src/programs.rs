//! Looking at a store's own app from outside, while it runs: how much it has written, and whether its window is showing.
//! The only thing this ever does to another program is minimise its window.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::library::Adapters;
use crate::turns::lock;

/// How much a running program has written to files since it started.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Written {
    /// Windows' number for it. A different one means that it has been restarted.
    pub process: u32,
    pub bytes: u64,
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
    /// Whether it's open and not minimised.
    fn is_showing(&self, window: &StoreWindow) -> bool;
    fn minimise(&self, window: &StoreWindow);
}

/// How long the owner could take to answer a store's question. After this, an open window is probably there for something else.
const FORGET_AFTER: Duration = Duration::from_secs(15 * 60);
/// A store that is still opening can show its window a little after the download starts.
const LOOK_FOR: Duration = Duration::from_secs(15);
const LOOK_EVERY: Duration = Duration::from_millis(500);

/// Puts a store's window away after an install, if it wasn't showing before.
pub struct Background {
    adapters: Adapters,
    desktop: Box<dyn Desktop>,
    opened: Mutex<Vec<(StoreWindow, Instant)>>,
}

impl Background {
    pub fn new(adapters: Adapters, desktop: Box<dyn Desktop>) -> Self {
        Self { adapters, desktop, opened: Mutex::default() }
    }

    /// Call this just before asking a store to install something.
    pub fn before_install(&self) {
        let mut opened = lock(&self.opened);
        opened.retain(|(_, at)| at.elapsed() < FORGET_AFTER);
        for window in self.adapters.iter().filter_map(|adapter| adapter.main_window()) {
            // Asking twice finds the window that the first time opened, which still isn't the owner's.
            if !opened.iter().any(|(known, _)| *known == window) && !self.desktop.is_showing(&window) {
                opened.push((window, Instant::now()));
            }
        }
    }

    /// Call this once the download has started, because the store's question can be part of its window. It minimises each
    /// window once, so it never fights the owner for it. True if none are left to wait for.
    pub fn put_away(&self) -> bool {
        let mut opened = lock(&self.opened);
        opened.retain(|(window, at)| {
            if at.elapsed() >= FORGET_AFTER {
                return false;
            }
            let showing = self.desktop.is_showing(window);
            if showing {
                self.desktop.minimise(window);
            }
            !showing
        });
        opened.is_empty()
    }

    /// Keeps looking for a short while, for a window that hasn't appeared yet.
    pub fn keep_away(self: Arc<Self>) {
        std::thread::spawn(move || {
            let started = Instant::now();
            while started.elapsed() < LOOK_FOR {
                std::thread::sleep(LOOK_EVERY);
                if self.put_away() {
                    return;
                }
            }
            lock(&self.opened).clear();
        });
    }
}

/// The real desktop.
pub struct ThisDesktop;

#[cfg(windows)]
mod windows {
    use std::os::windows::ffi::OsStringExt;

    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, HWND, INVALID_HANDLE_VALUE, LPARAM};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS};
    use windows_sys::Win32::System::Threading::{GetProcessIoCounters, IO_COUNTERS, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SW_SHOWMINNOACTIVE, ShowWindowAsync};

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
            worked.then_some(Written { process, bytes: counted.WriteTransferCount })
        })
    }

    fn belongs_to(handle: HWND, window: &StoreWindow) -> bool {
        let mut title = [0u16; 64];
        // SAFETY: Windows checks the window still exists, and is told how long `title` is.
        let length = unsafe { GetWindowTextW(handle, title.as_mut_ptr(), title.len() as i32) };
        if until_zero(&title[..usize::try_from(length).unwrap_or(0)]) != window.title {
            return false;
        }
        let mut process = 0;
        // SAFETY: `process` is a number for Windows to fill in.
        unsafe { GetWindowThreadProcessId(handle, &mut process) };
        // Anything can call its window the same, so check whose it is.
        look_at(process).and_then(|process| file_of(&process)).is_some_and(|file| {
            let named = file.file_name().and_then(|name| name.to_str()).is_some_and(|name| window.programs.iter().any(|program| name.eq_ignore_ascii_case(program)));
            let inside = file.to_str().zip(window.folder.to_str()).is_some_and(|(file, folder)| Path::new(&folder_key(file)).starts_with(folder_key(folder)));
            named && inside
        })
    }

    /// The windows of that store which are open and not minimised.
    fn showing(window: &StoreWindow) -> Vec<HWND> {
        unsafe extern "system" fn add(handle: HWND, list: LPARAM) -> i32 {
            // SAFETY: `list` is the one given to `EnumWindows` below, which finishes before it goes away.
            let list = unsafe { &mut *(list as *mut Vec<HWND>) };
            // SAFETY: both only take a window, and Windows checks it still exists.
            if unsafe { IsWindowVisible(handle) != 0 && IsIconic(handle) == 0 } {
                list.push(handle);
            }
            1
        }
        let mut found: Vec<HWND> = Vec::new();
        // SAFETY: `add` matches what Windows expects, and `found` outlives the call.
        unsafe { EnumWindows(Some(add), &raw mut found as LPARAM) };
        found.retain(|handle| belongs_to(*handle, window));
        found
    }

    impl Desktop for ThisDesktop {
        fn is_showing(&self, window: &StoreWindow) -> bool {
            !showing(window).is_empty()
        }

        fn minimise(&self, window: &StoreWindow) {
            for handle in showing(window) {
                // SAFETY: this only takes a window and a number, and doesn't wait for the other program.
                unsafe { ShowWindowAsync(handle, SW_SHOWMINNOACTIVE) };
            }
        }
    }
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
    fn is_showing(&self, _window: &StoreWindow) -> bool {
        false
    }

    fn minimise(&self, _window: &StoreWindow) {}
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
        showing: AtomicBool,
        minimised: AtomicUsize,
    }

    impl Desktop for Arc<Screen> {
        fn is_showing(&self, _window: &StoreWindow) -> bool {
            self.showing.load(SeqCst)
        }

        fn minimise(&self, _window: &StoreWindow) {
            self.showing.store(false, SeqCst);
            self.minimised.fetch_add(1, SeqCst);
        }
    }

    fn background() -> (Arc<Screen>, Background) {
        let screen = Arc::new(Screen::default());
        let adapters: Vec<Arc<dyn StoreAdapter>> = vec![Arc::new(Store)];
        (Arc::clone(&screen), Background::new(adapters.into(), Box::new(screen)))
    }

    #[test]
    fn puts_away_a_window_that_installing_opened_but_only_once() {
        let (screen, background) = background();
        background.before_install();
        assert!(!background.put_away(), "it hasn't appeared yet");
        screen.showing.store(true, SeqCst);
        // Asking again while the store's window is there doesn't make it the owner's.
        background.before_install();
        assert!(background.put_away());
        // The owner opens it themselves.
        screen.showing.store(true, SeqCst);
        assert!(background.put_away());
        assert_eq!(screen.minimised.load(SeqCst), 1);
    }

    #[test]
    fn leaves_a_window_alone_that_was_already_showing() {
        let (screen, background) = background();
        screen.showing.store(true, SeqCst);
        background.before_install();
        assert!(background.put_away());
        assert_eq!(screen.minimised.load(SeqCst), 0);
    }

    #[cfg(windows)]
    #[test]
    fn counts_what_a_running_program_has_written() {
        let me = std::env::current_exe().unwrap();
        let before = written_by(&me).unwrap();
        let file = tempfile::NamedTempFile::new().unwrap();
        std::fs::write(file.path(), vec![1; 3_000_000]).unwrap();
        let after = written_by(&me).unwrap();
        assert_eq!(before.process, after.process);
        assert!(after.bytes - before.bytes >= 3_000_000);
        assert_eq!(written_by(&me.with_file_name("not-running.exe")), None);
    }

    #[cfg(windows)]
    #[test]
    fn minimises_only_the_window_that_matches() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, DispatchMessageW, MSG, PM_REMOVE, PeekMessageW, WS_OVERLAPPEDWINDOW, WS_VISIBLE};

        const TITLE: &str = "Aether test window";
        let me = std::env::current_exe().unwrap();
        let program: &'static str = me.file_name().unwrap().to_str().unwrap().to_owned().leak();
        let mine = StoreWindow { title: TITLE, folder: me.parent().unwrap().to_owned(), programs: vec![program].leak() };
        let elsewhere = StoreWindow { folder: "C:\\Somewhere else".into(), ..mine.clone() };
        let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain([0]).collect() };
        let (kind, title) = (wide("STATIC"), wide(TITLE));
        let nothing = std::ptr::null_mut();
        assert!(!ThisDesktop.is_showing(&mine));
        // SAFETY: both strings end with a zero and outlive the call. The rest are numbers, or allowed to be empty.
        let handle = unsafe { CreateWindowExW(0, kind.as_ptr(), title.as_ptr(), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 0, 0, 300, 200, nothing, nothing, nothing, nothing) };
        assert!(!handle.is_null());
        assert!(ThisDesktop.is_showing(&mine));
        assert!(!ThisDesktop.is_showing(&elsewhere));
        ThisDesktop.minimise(&mine);
        let started = Instant::now();
        while ThisDesktop.is_showing(&mine) && started.elapsed() < Duration::from_secs(5) {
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
        assert!(!ThisDesktop.is_showing(&mine));
        // SAFETY: made above, on this thread.
        unsafe { DestroyWindow(handle) };
    }
}
