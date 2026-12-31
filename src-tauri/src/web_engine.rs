//! Windows' own web engine, WebView2, which draws Aether's page. Microsoft makes it send some diagnostics that no app
//! can turn off. Everything here turns off or blocks the rest, because the page itself never needs to connect.

use std::path::Path;
use std::sync::{Mutex, PoisonError, mpsc};

use aether_core::themes::Theme;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL, COREWEBVIEW2_PERMISSION_STATE_DENY, CreateCoreWebView2EnvironmentWithOptions, GetAvailableCoreWebView2BrowserVersionString, ICoreWebView2Controller, ICoreWebView2Environment, ICoreWebView2EnvironmentOptions,
    ICoreWebView2_19, ICoreWebView2Settings4, ICoreWebView2Settings8,
};
use webview2_com::{CoreWebView2EnvironmentOptions, CreateCoreWebView2EnvironmentCompletedHandler, PermissionRequestedEventHandler, WindowCloseRequestedEventHandler, wait_with_pump};
use windows::Win32::Foundation::{COLORREF, E_POINTER, E_UNEXPECTED, HWND};
use windows::Win32::Graphics::Dwm::{DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWINDOWATTRIBUTE, DwmSetWindowAttribute};
use windows::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_MEMORY, SND_NODEFAULT};
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoTaskMemFree};
use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, MB_ICONERROR, MB_OK, MessageBoxW, SM_CXSMICON, SW_SHOWNOACTIVATE, ShowWindow};
use windows::core::{BOOL, Error, HSTRING, Interface, PCWSTR, PWSTR, w};

/// The page's own addresses end in ".localhost" and are answered by Aether, so nothing it needs is blocked.
/// Going through a proxy would skip the last rule, so it doesn't use one.
const ARGUMENTS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
    --disable-background-networking --disable-component-update --disable-domain-reliability --no-pings --no-proxy-server \
    --host-resolver-rules=\"MAP * ~NOTFOUND , EXCLUDE *.localhost , EXCLUDE 127.0.0.1\"";

/// For a store's own window, which has to reach the store, its payment pages and the owner's bank.
/// What Aether turns off in its own window stays off here too.
const STORE_ARGUMENTS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
    --disable-background-networking --disable-component-update --disable-domain-reliability --no-pings";

/// Whether the engine is on this PC at all.
pub fn is_installed() -> bool {
    let mut version = PWSTR::null();
    // SAFETY: Windows writes the version here if it finds one, and then it is Aether's to free.
    unsafe {
        let found = GetAvailableCoreWebView2BrowserVersionString(PCWSTR::null(), &mut version).is_ok() && !version.is_null();
        CoTaskMemFree(Some(version.as_ptr().cast()));
        found
    }
}

/// Starts the engine for Aether's own page, with its files in `folder`. It can't find any website.
pub fn start(folder: &Path) -> Result<ICoreWebView2Environment, Box<dyn std::error::Error>> {
    start_with(folder, ARGUMENTS)
}

/// Starts a separate engine for one store's window. Its `folder` keeps that store's sign-in, which the engine encrypts with Windows.
pub fn start_for_store(folder: &Path) -> Result<ICoreWebView2Environment, Box<dyn std::error::Error>> {
    start_with(folder, STORE_ARGUMENTS)
}

fn start_with(folder: &Path, arguments: &str) -> Result<ICoreWebView2Environment, Box<dyn std::error::Error>> {
    let (done, environment) = mpsc::channel();
    let options = CoreWebView2EnvironmentOptions::default();
    let finished = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |code, environment| {
        done.send(code.and_then(|()| environment.ok_or_else(|| E_POINTER.into()))).map_err(|_| Error::from(E_UNEXPECTED))
    }));
    // SAFETY: this is the thread that draws the window, as the engine needs, and every value outlives the call.
    unsafe {
        // The engine needs this, and Tauri only does it later, when it makes a window. False means it was already done.
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        options.set_additional_browser_arguments(arguments.into());
        // Says Aether deals with crashes itself, so Microsoft isn't sent any. Aether doesn't send them anywhere either.
        options.set_is_custom_crash_reporting_enabled(true);
        // This downloads lists of trackers to block. Aether's page has none, and it can break a store's payment pages.
        options.set_enable_tracking_prevention(false);
        options.set_are_browser_extensions_enabled(false);
        options.set_language("en-GB".into());
        CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &HSTRING::from(folder), &ICoreWebView2EnvironmentOptions::from(options), &finished)?;
    }
    Ok(wait_with_pump(environment)??)
}

/// Turns off what a browser does and a desktop app doesn't. An older engine may not have every switch.
pub fn lock_down(controller: &ICoreWebView2Controller) {
    // SAFETY: Tauri gives this on the thread that draws the window, as the engine needs.
    unsafe {
        let Ok(settings) = controller.CoreWebView2().and_then(|view| view.Settings()) else { return };
        let _ = settings.SetAreDefaultContextMenusEnabled(false);
        if let Ok(settings) = settings.cast::<ICoreWebView2Settings4>() {
            let _ = settings.SetIsPasswordAutosaveEnabled(false);
        }
        // Checks addresses with Microsoft.
        if let Ok(settings) = settings.cast::<ICoreWebView2Settings8>() {
            let _ = settings.SetIsReputationCheckingRequired(false);
        }
    }
}

/// For a store's window. Never saves a password or card, and refuses the camera, microphone, location and anything else a site can ask for.
pub fn restrict_store(controller: &ICoreWebView2Controller, close: impl Fn() + 'static) {
    // SAFETY: Tauri gives this on the thread that draws the window, as the engine needs, and every value outlives its call.
    unsafe {
        let Ok(view) = controller.CoreWebView2() else { return };
        if let Ok(settings) = view.Settings() {
            let _ = settings.SetAreDevToolsEnabled(false);
            if let Ok(settings) = settings.cast::<ICoreWebView2Settings4>() {
                let _ = settings.SetIsPasswordAutosaveEnabled(false);
                let _ = settings.SetIsGeneralAutofillEnabled(false);
            }
            if let Ok(settings) = settings.cast::<ICoreWebView2Settings8>() {
                let _ = settings.SetIsReputationCheckingRequired(false);
            }
        }
        let mut token = 0;
        let refuse = PermissionRequestedEventHandler::create(Box::new(|_, asked| asked.map_or(Ok(()), |asked| asked.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY))));
        let _ = view.add_PermissionRequested(&refuse, &mut token);
        // A payment window closes itself when it's done. Without this, an empty window can be left behind.
        let finished = WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
            close();
            Ok(())
        }));
        let _ = view.add_WindowCloseRequested(&finished, &mut token);
    }
}

/// Lets the engine put most of a page's memory aside while nobody can see it. The page carries on, and older engines ignore this.
pub fn use_less_memory(controller: &ICoreWebView2Controller, less: bool) {
    let level = if less { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
    // SAFETY: the page is open, and this runs on the thread it belongs to.
    unsafe {
        if let Ok(view) = controller.CoreWebView2().and_then(|view| view.cast::<ICoreWebView2_19>()) {
            let _ = view.SetMemoryUsageTargetLevel(level);
        }
    }
}

/// How wide Windows draws an icon in the tray, in dots.
pub fn small_icon_size() -> u32 {
    // SAFETY: this only takes a number. It gives 0 if it doesn't know.
    u32::try_from(unsafe { GetSystemMetrics(SM_CXSMICON) }).ok().filter(|size| *size > 0).unwrap_or(16)
}

pub fn paint_title_bar(window: HWND, theme: &Theme) {
    fn set<T>(window: HWND, what: DWMWINDOWATTRIBUTE, value: T) {
        // SAFETY: `value` is the type Windows documents for `what`, and outlives the call. Older versions of Windows refuse some.
        let _ = unsafe { DwmSetWindowAttribute(window, what, (&raw const value).cast(), size_of::<T>() as u32) };
    }
    let colour = |(r, g, b): (u8, u8, u8)| COLORREF(u32::from_le_bytes([r, g, b, 0]));
    set(window, DWMWA_USE_IMMERSIVE_DARK_MODE, BOOL::from(theme.dark));
    set(window, DWMWA_CAPTION_COLOR, colour(theme.bg));
    set(window, DWMWA_TEXT_COLOR, colour(theme.mute));
}

/// Shows a window and leaves the one in use active.
pub fn show_quietly(window: HWND) {
    // SAFETY: this only takes a window, and Windows checks it still exists. It returns whether it was showing before.
    let _ = unsafe { ShowWindow(window, SW_SHOWNOACTIVATE) };
}

/// Starts a sound in place of any that is still playing, and carries on. `wav` is a whole .wav file.
pub fn play_sound(wav: Vec<u8>) {
    static PLAYING: Mutex<Vec<u8>> = Mutex::new(Vec::new());
    let mut playing = PLAYING.lock().unwrap_or_else(PoisonError::into_inner);
    // SAFETY: this only stops the last sound, so that Windows has finished with it before it goes.
    let _ = unsafe { PlaySoundW(PCWSTR::null(), None, SND_NODEFAULT) };
    *playing = wav;
    // SAFETY: with SND_MEMORY this is the sound itself, not a name. It stays where it is until the next one stops it.
    let _ = unsafe { PlaySoundW(PCWSTR(playing.as_ptr().cast()), None, SND_MEMORY | SND_ASYNC | SND_NODEFAULT) };
}

pub fn message_box(words: &str) {
    // SAFETY: both strings outlive the call.
    unsafe { MessageBoxW(None, &HSTRING::from(words), w!("Aether"), MB_OK | MB_ICONERROR) };
}
