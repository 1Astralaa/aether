//! Aether's window. Everything it shows comes from `aether-core`.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
#[cfg(windows)]
mod web_engine;
mod window;

use std::path::Path;
use std::sync::Arc;

use aether_core::accounts::Accounts;
use aether_core::carry_over::{DATABASE, carry_over};
use aether_core::database::Database;
use aether_core::downloads::Downloads;
use aether_core::library::{ART, ART_SCHEME, Adapters, Library};
use aether_core::net::{ActivityLog, NetworkGate};
use aether_core::news::News;
use aether_core::settings::Settings;
use aether_core::shop::pictures::Pictures;
use aether_core::shop::{OpenAddress, Shop};
use aether_core::start::{open_address, start_program};
use aether_core::time::real_clock;
use aether_core::vault::{WindowsVault, electron};
use aether_core::{Result, stores};
use tauri::http::{Response, StatusCode, header};
use tauri::{App, Manager, RunEvent};

/// Everything the window can ask for.
pub struct Aether {
    pub settings: Settings,
    pub activity: Arc<ActivityLog>,
    pub gate: Arc<NetworkGate>,
    pub accounts: Arc<Accounts>,
    pub library: Arc<Library>,
    pub downloads: Downloads,
    pub shop: Shop,
    pub news: News,
    pub open: OpenAddress,
}

impl Aether {
    /// `folder` is where Aether keeps its own files, and `older` is where the Electron version kept them.
    fn open(folder: &Path, older: &Path) -> Result<Self> {
        // If this fails, Aether starts fresh. The older version's files are never changed.
        let _ = carry_over(older, folder, &|secret| electron::decrypt(older, secret), &WindowsVault);
        let db = std::fs::create_dir_all(folder).map_err(Into::into).and_then(|()| Database::open(&folder.join(DATABASE))).unwrap_or_else(|_| Database::unavailable());
        let settings = Settings::new(db.clone());
        let activity = Arc::new(ActivityLog::new(db.clone()));
        let gate = Arc::new(NetworkGate::new(Arc::clone(&activity))?);
        gate.set_online(settings.online());

        let open: OpenAddress = Arc::new(open_address);
        let adapters: Adapters = stores::on_this_pc();
        let accounts = Arc::new(Accounts::new(db.clone(), Arc::clone(&gate), Arc::clone(&adapters), Box::new(WindowsVault), real_clock()));
        let library = Arc::new(Library::new(Arc::clone(&adapters), accounts.clone(), Arc::clone(&open), Box::new(start_program)));
        let mine = Arc::clone(&library);
        let pictures = |host| Pictures::new(host, folder.join(format!("{host}-pictures")), Arc::clone(&gate));
        let shop = Shop::new(db.clone(), Arc::clone(&gate), &stores::FEEDS, pictures("shop"), Box::new(move || mine.get().games), Arc::clone(&open), real_clock());
        let news = News::new(db, Arc::clone(&gate), &stores::NEWS, pictures("news"), Arc::clone(&open), real_clock());
        Ok(Self { settings, activity, gate, accounts, library, downloads: Downloads::new(adapters, Arc::clone(&open)), shop, news, open })
    }

    /// Lets the page show saved pictures without giving it any access to files.
    fn picture(&self, address: &str) -> Option<Vec<u8>> {
        let file = self
            .library
            .art_file(address)
            .or_else(|| self.downloads.art_file(address))
            .or_else(|| self.shop.pictures().file(address))
            .or_else(|| self.news.pictures().file(address))?;
        std::fs::read(file).ok()
    }
}

fn start(app: &mut App) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let paths = app.path();
    let aether = Arc::new(Aether::open(&paths.app_data_dir()?, &paths.data_dir()?.join("Aether"))?);
    app.manage(Arc::clone(&aether));
    window::open(app, &aether.settings)
}

fn cant_open() -> ! {
    window::explain(
        "Aether couldn’t open its window.\n\nRestart your PC and try again. If that doesn’t help, install Microsoft Edge WebView2 Runtime from Microsoft’s website, then open Aether.",
    );
    std::process::exit(1)
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| window::bring_forward(app)))
        .register_asynchronous_uri_scheme_protocol(ART_SCHEME, |context, request, responder| {
            let app = context.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                let address = format!("{ART}{}", request.uri().path().trim_start_matches('/'));
                let picture = app.try_state::<Arc<Aether>>().and_then(|aether| aether.picture(&address));
                let mut response = Response::new(picture.clone().unwrap_or_default());
                match picture {
                    Some(_) => {
                        response.headers_mut().insert(header::CONTENT_TYPE, header::HeaderValue::from_static("image/jpeg"));
                    }
                    None => *response.status_mut() = StatusCode::NOT_FOUND,
                }
                responder.respond(response);
            });
        })
        .setup(|app| {
            if start(app).is_err() {
                cant_open();
            }
            Ok(())
        })
        .invoke_handler(commands::all())
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|app, event| {
            // A download or a check still running stops here, so nothing outlives the window.
            if let (RunEvent::Exit, Some(aether)) = (event, app.try_state::<Arc<Aether>>()) {
                aether.gate.set_online(false);
            }
        }),
        Err(_) => cant_open(),
    }
}
