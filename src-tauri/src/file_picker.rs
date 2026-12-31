//! Choosing an .exe to add: Windows' own file picker, and files dropped on Aether's window. The page never names a file.
//! It only hears what `stores/own.rs` makes of the one the owner chose.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use aether_core::shared::{FileDrag, PickResult};
use tauri::async_runtime::{Receiver, Sender, channel};
use tauri::{AppHandle, DragDropEvent, Manager};

use crate::Aether;

/// Who wants to know about files dragged over the window, and the last thing nobody was there to hear.
#[derive(Default)]
pub struct Drags(Mutex<(Option<Sender<FileDrag>>, Option<FileDrag>)>);

impl Drags {
    fn say(&self, news: FileDrag) {
        let mut inner = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let (waiting, missed) = &mut *inner;
        *missed = match waiting.take() {
            Some(page) => page.try_send(news).err().map(|error| error.into_inner()),
            None => Some(news),
        };
    }

    /// Hears the next one. Only one can wait, so if the page loads again, the one before hears nothing more.
    pub fn next(&self) -> Receiver<FileDrag> {
        let mut inner = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let (page, news) = channel(1);
        match inner.1.take() {
            Some(missed) => {
                let _ = page.try_send(missed);
                inner.0 = None;
            }
            None => inner.0 = Some(page),
        }
        news
    }
}

/// Checks a file and remembers it until the owner adds it. None if they chose nothing.
pub fn consider(aether: &Aether, file: Option<PathBuf>) -> PickResult {
    match file.map(|file| aether.own.pick(&file)) {
        Some(Ok(picked)) => PickResult { picked: Some(aether.library.look_up(picked)), problem: None },
        Some(Err(problem)) => PickResult { picked: None, problem: Some(problem) },
        None => PickResult::default(),
    }
}

/// Files dragged over or dropped on the window.
pub fn dragged(app: &AppHandle, event: &DragDropEvent) {
    match event {
        DragDropEvent::Enter { .. } => app.state::<Drags>().say(FileDrag::Over),
        DragDropEvent::Leave => app.state::<Drags>().say(FileDrag::Left),
        DragDropEvent::Drop { paths, .. } => {
            let (app, paths) = (app.clone(), paths.clone());
            // Reading a file could take a moment, and this is the thread that draws the window.
            std::thread::spawn(move || {
                let result = match &paths[..] {
                    [file] => consider(app.state::<Arc<Aether>>().inner(), Some(file.clone())),
                    [] => PickResult { picked: None, problem: Some("Aether couldn’t tell which file that was. Press Choose a file instead.".into()) },
                    _ => PickResult { picked: None, problem: Some("Drop one file at a time. Choose the .exe that starts the game or app.".into()) },
                };
                app.state::<Drags>().say(FileDrag::Dropped { result });
            });
        }
        _ => {}
    }
}

/// Shows Windows' file picker in front of the window with this handle, and waits. None if the owner cancelled.
#[cfg(windows)]
pub fn ask(owner: isize) -> Result<Option<PathBuf>, &'static str> {
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::Foundation::{ERROR_CANCELLED, HWND};
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize};
    use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
    use windows::Win32::UI::Shell::{FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FOS_NOCHANGEDIR, FileOpenDialog, IFileOpenDialog, SIGDN_FILESYSPATH};
    use windows::core::w;

    const FAILED: &str = "Windows’ file picker didn’t open. Drop the .exe on Aether instead.";

    fn show(owner: isize) -> windows::core::Result<Option<PathBuf>> {
        // SAFETY: COM was started on this thread, and every value outlives its call. Windows gives the path to Aether to free.
        unsafe {
            let picker: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            picker.SetTitle(w!("Choose a game or app"))?;
            picker.SetOkButtonLabel(w!("Choose"))?;
            picker.SetFileTypes(&[COMDLG_FILTERSPEC { pszName: w!("Programs (*.exe)"), pszSpec: w!("*.exe") }])?;
            picker.SetOptions(picker.GetOptions()? | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR)?;
            match picker.Show(Some(HWND(owner as *mut _))) {
                Err(error) if error.code() == ERROR_CANCELLED.to_hresult() => return Ok(None),
                shown => shown?,
            }
            let path = picker.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
            let file = std::ffi::OsString::from_wide(path.as_wide());
            CoTaskMemFree(Some(path.as_ptr().cast()));
            Ok(Some(file.into()))
        }
    }

    // The picker needs a thread of its own, so that the window behind it can still be drawn.
    let asked = std::thread::spawn(move || {
        // SAFETY: undone below, on the same thread, once everything made with it has gone.
        unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()? };
        let file = show(owner);
        // SAFETY: as above.
        unsafe { CoUninitialize() };
        file
    });
    asked.join().map_err(|_| FAILED)?.map_err(|_| FAILED)
}

#[cfg(not(windows))]
pub fn ask(_owner: isize) -> Result<Option<PathBuf>, &'static str> {
    Err("Aether only has a file picker on Windows.")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_the_page_about_each_drag_once() {
        let drags = Drags::default();
        let mut first = drags.next();
        drags.say(FileDrag::Over);
        assert_eq!(first.blocking_recv(), Some(FileDrag::Over));
        // Dropped before the page asked again.
        drags.say(FileDrag::Left);
        assert_eq!(drags.next().blocking_recv(), Some(FileDrag::Left));
        let mut before = drags.next();
        let mut now = drags.next();
        assert_eq!(before.blocking_recv(), None, "the page loaded again");
        drags.say(FileDrag::Over);
        assert_eq!(now.blocking_recv(), Some(FileDrag::Over));
    }
}
