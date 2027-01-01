//! Handing over to games, stores and the browser.

use std::process::{Command, Stdio};

use url::Url;

use crate::stores::Program;
use crate::{Error, Result};

/// Starts a program by itself, never through a shell. It carries on when Aether closes.
pub fn start_program(program: &Program) -> Result<()> {
    let mut command = Command::new(&program.file);
    command.args(&program.options).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if let Some(folder) = &program.folder {
        command.current_dir(folder);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x8;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x200;
        command.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
        // Otherwise a question from the program, such as where to install a game, could open behind Aether.
        // SAFETY: this only takes a number. If Windows refuses, nothing changes.
        unsafe { windows_sys::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow(windows_sys::Win32::UI::WindowsAndMessaging::ASFW_ANY) };
    }
    match command.spawn().map_err(Error::from) {
        // Windows can ask the owner itself, but only takes options for that as one line of text, which Aether never makes.
        Err(Error::NeedsPermission) if program.options.is_empty() => ask_to_start(program),
        started => started.map(drop),
    }
}

/// Has Windows start a program that needs an administrator's permission. Windows asks the owner for it.
#[cfg(windows)]
fn ask_to_start(program: &Program) -> Result<()> {
    let folder = program.folder.as_deref().and_then(std::path::Path::to_str).unwrap_or_default();
    hand_to_windows(program.file.to_str().ok_or(Error::Missing)?, folder)
}

#[cfg(not(windows))]
fn ask_to_start(_program: &Program) -> Result<()> {
    Err(Error::NeedsPermission)
}

/// Opens a file or an address, never with any options.
#[cfg(windows)]
fn hand_to_windows(what: &str, folder: &str) -> Result<()> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain([0]).collect() };
    let (verb, what, start) = (wide("open"), wide(what), wide(folder));
    let start = if folder.is_empty() { null() } else { start.as_ptr() };
    // SAFETY: every string ends with a zero and outlives the call. The rest are allowed to be empty.
    let result = unsafe { ShellExecuteW(null_mut(), verb.as_ptr(), what.as_ptr(), null(), start, SW_SHOWNORMAL) };
    // Windows gives a number above 32 when it worked.
    if result as usize > 32 { Ok(()) } else { Err(Error::Other("Windows couldn’t open it.")) }
}

/// Windows' own page for one app, where the owner can uninstall it.
const APP_SETTINGS: &str = "ms-settings:appsfeatures-app?";

/// Only web pages, the stores' own apps and Windows' page for one app. Anything else, such as a file, is refused.
pub fn can_open(address: &str) -> bool {
    address.starts_with(APP_SETTINGS) || Url::parse(address).is_ok_and(|url| matches!(url.scheme(), "https" | "steam" | "com.epicgames.launcher"))
}

/// Asks Windows to open an address with whatever program the owner uses for it.
#[cfg(windows)]
pub fn open_address(address: &str) -> Result<()> {
    if can_open(address) { hand_to_windows(address, "") } else { Err(Error::Other("Aether doesn’t open that kind of address.")) }
}

#[cfg(not(windows))]
pub fn open_address(_address: &str) -> Result<()> {
    Err(Error::Other("Aether only opens addresses on Windows."))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn starts_a_program_and_says_when_it_cant() {
        let program = |file: PathBuf| Program { file, options: vec!["--list".into()], folder: None };
        assert_eq!(start_program(&program(std::env::current_exe().unwrap())), Ok(()));
        assert_eq!(start_program(&program("/no/such/program".into())), Err(Error::Missing));
    }

    #[test]
    fn opens_only_web_pages_and_the_stores_apps() {
        for good in ["https://store.steampowered.com/app/11/", "steam://rungameid/20", "com.epicgames.launcher://apps/a%3Ab%3Ac?action=launch", "ms-settings:appsfeatures-app?Studio.Game_0123456789abc"] {
            assert!(can_open(good));
        }
        for bad in ["http://example.com", "file:///C:/Windows/System32/calc.exe", "C:\\Windows\\System32\\calc.exe", "calc.exe", "ms-settings:", "ms-settings:windowsupdate", "", "javascript:alert(1)"] {
            assert!(!can_open(bad), "{bad}");
        }
    }
}
