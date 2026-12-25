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
    command.spawn()?;
    Ok(())
}

/// Only web pages and the stores' own apps. Anything else, such as a file, is refused.
pub fn can_open(address: &str) -> bool {
    Url::parse(address).is_ok_and(|url| matches!(url.scheme(), "https" | "steam" | "com.epicgames.launcher"))
}

/// Asks Windows to open an address with whatever program the owner uses for it.
#[cfg(windows)]
pub fn open_address(address: &str) -> Result<()> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    if !can_open(address) {
        return Err(Error::Other("Aether doesn’t open that kind of address."));
    }
    let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain([0]).collect() };
    let (verb, address) = (wide("open"), wide(address));
    // SAFETY: both strings end with a zero and outlive the call. The rest are allowed to be empty.
    let result = unsafe { ShellExecuteW(null_mut(), verb.as_ptr(), address.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    // Windows gives a number above 32 when it worked.
    if result as usize > 32 { Ok(()) } else { Err(Error::Other("Windows couldn’t open the address.")) }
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
        for good in ["https://store.steampowered.com/app/11/", "steam://rungameid/20", "com.epicgames.launcher://apps/a%3Ab%3Ac?action=launch"] {
            assert!(can_open(good));
        }
        for bad in ["http://example.com", "file:///C:/Windows/System32/calc.exe", "C:\\Windows\\System32\\calc.exe", "calc.exe", "ms-settings:", "", "javascript:alert(1)"] {
            assert!(!can_open(bad), "{bad}");
        }
    }
}
