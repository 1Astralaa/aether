//! What right-clicking Aether on the taskbar offers, above what Windows puts there itself: Home, Library and Store.
//! Windows keeps the list, so it also works while Aether is closed. Each one starts Aether with the page's name.

use std::path::Path;

use aether_core::shared::AskedPage;
use windows::Win32::Storage::EnhancedStorage::PKEY_Title;
use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize};
use windows::Win32::UI::Shell::Common::{IObjectArray, IObjectCollection};
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::{DestinationList, EnumerableObjectCollection, ICustomDestinationList, IShellLinkW, ShellLink};
use windows::core::{HSTRING, Interface, Result};

use crate::tray::{PAGES, argument};

/// Writes the list again each time Aether opens, in case the program has moved. Without it, everything else still works.
/// Aether's shortcuts are saved with its `identifier`, and Windows works out its own name for a program started without one.
/// The list is saved under both, because telling Windows to use one name could give a pinned Aether a second button.
pub fn write(identifier: String) {
    std::thread::spawn(move || {
        let Ok(program) = std::env::current_exe() else { return };
        // SAFETY: undone below, on the same thread, once everything made with it has gone.
        if unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok() {
            let _ = save(&program, Some(&identifier));
            let _ = save(&program, None);
            // SAFETY: as above.
            unsafe { CoUninitialize() };
        }
    });
}

fn save(program: &Path, identifier: Option<&str>) -> Result<()> {
    // SAFETY: COM was started on this thread, and every value outlives the call it is for.
    unsafe {
        let list: ICustomDestinationList = CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
        if let Some(identifier) = identifier {
            list.SetAppID(&HSTRING::from(identifier))?;
        }
        let mut room = 0;
        let _: IObjectArray = list.BeginList(&mut room)?;
        let tasks: IObjectCollection = CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
        for (page, name) in PAGES {
            tasks.AddObject(&link(program, page, name)?)?;
        }
        list.AddUserTasks(&tasks)?;
        list.CommitList()
    }
}

fn link(program: &Path, page: AskedPage, name: &str) -> Result<IShellLinkW> {
    let file = HSTRING::from(program);
    // SAFETY: as in `save`.
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&file)?;
        link.SetArguments(&HSTRING::from(argument(page)))?;
        link.SetIconLocation(&file, 0)?;
        // Windows shows this as the name.
        let about: IPropertyStore = link.cast()?;
        about.SetValue(&PKEY_Title, &PROPVARIANT::from(name))?;
        about.Commit()?;
        Ok(link)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_accepts_the_list() {
        // SAFETY: undone below, on the same thread.
        unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.unwrap();
        let program = std::env::current_exe().unwrap();
        let id = "aether.launcher.test";
        save(&program, Some(id)).unwrap();
        let mut words = [0; 100];
        // SAFETY: as in `save`. Windows is told how long `words` is by its type.
        unsafe {
            link(&program, AskedPage::Library, "Library").unwrap().GetArguments(&mut words).unwrap();
            let list: ICustomDestinationList = CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER).unwrap();
            list.DeleteList(&HSTRING::from(id)).unwrap();
            drop(list);
            CoUninitialize();
        }
        assert_eq!(String::from_utf16_lossy(&words).trim_end_matches('\0'), "--open=library");
    }
}
