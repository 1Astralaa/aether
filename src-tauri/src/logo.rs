//! Shows a new logo after an update. Windows keeps its own copy of a program's logo, and doesn't look for a new one when the
//! program is replaced, so the taskbar would go on showing the old one even after Aether is opened again.
//!
//! Aether's setup starts this with `--refresh-logo`, before it opens Aether. It only saves Aether's own shortcuts again.

use std::ffi::OsString;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::{Path, PathBuf};

use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, IPersistFile, STGM_READWRITE};
use windows::Win32::UI::Shell::{
    FOLDERID_Desktop, FOLDERID_Programs, FOLDERID_RoamingAppData, IShellLinkW, KF_FLAG_DEFAULT, SHCNE_ASSOCCHANGED, SHCNE_UPDATEITEM, SHCNF_FLUSH, SHCNF_IDLIST, SHCNF_PATHW,
    SHChangeNotify, SHGetKnownFolderPath, SLGP_RAWPATH, ShellLink,
};
use windows::core::{GUID, HSTRING, Interface, PCWSTR, Result};

const PINNED: &str = r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar";

/// Anything that fails is left as it is, because an old logo is better than a failed update.
pub fn refresh(program: &Path) {
    // SAFETY: this is the only thing the program does, on the thread it starts with.
    let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    say_changed(program);
    for shortcut in shortcuts() {
        if save_again(&shortcut, program).unwrap_or(false) {
            say_changed(&shortcut);
        }
    }
    // SAFETY: this event has nothing to point to.
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST | SHCNF_FLUSH, None, None) };
}

/// Every shortcut that could be Aether's.
fn shortcuts() -> Vec<PathBuf> {
    let mut all: Vec<PathBuf> = [&FOLDERID_Programs, &FOLDERID_Desktop].into_iter().filter_map(folder).map(|folder| folder.join("Aether.lnk")).filter(|file| file.exists()).collect();
    if let Some(files) = folder(&FOLDERID_RoamingAppData).and_then(|roaming| std::fs::read_dir(roaming.join(PINNED)).ok()) {
        all.extend(files.flatten().map(|file| file.path()).filter(|file| file.extension().is_some_and(|kind| kind.eq_ignore_ascii_case("lnk"))));
    }
    all
}

fn folder(id: &GUID) -> Option<PathBuf> {
    // SAFETY: Windows gives text that ends in a zero, which is freed once it has been copied.
    unsafe {
        let text = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let path = PathBuf::from(OsString::from_wide(text.as_wide()));
        CoTaskMemFree(Some(text.0.cast()));
        Some(path)
    }
}

/// Saves a shortcut just as it was, which makes Windows read it again. False if it opens something other than `program`.
fn save_again(shortcut: &Path, program: &Path) -> Result<bool> {
    let file = HSTRING::from(shortcut);
    let mut target = [0; 1024];
    // SAFETY: every text ends in a zero and outlives the call it is for, and `target` is as long as Windows is told.
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let saved: IPersistFile = link.cast()?;
        saved.Load(&file, STGM_READWRITE)?;
        link.GetPath(&mut target, std::ptr::null_mut(), SLGP_RAWPATH.0 as u32)?;
        let length = target.iter().position(|&letter| letter == 0).unwrap_or(target.len());
        if !OsString::from_wide(&target[..length]).eq_ignore_ascii_case(program) {
            return Ok(false);
        }
        saved.Save(PCWSTR(file.as_ptr()), true)?;
    }
    Ok(true)
}

fn say_changed(file: &Path) {
    let text: Vec<u16> = file.as_os_str().encode_wide().chain([0]).collect();
    // SAFETY: the text ends in a zero, and Windows has finished with it by the time this returns.
    unsafe { SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW | SHCNF_FLUSH, Some(text.as_ptr().cast()), None) };
}
