//! Aether's window. Everything it shows comes from `aether-core`.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod file_picker;
#[cfg(windows)]
mod jump_list;
#[cfg(windows)]
mod logo;
mod music;
mod next;
mod overlay;
mod popup;
#[cfg(feature = "rehearsal")]
mod rehearsal;
mod shortcut;
mod store_window;
mod tray;
#[cfg(windows)]
mod web_engine;
mod window;

use std::path::{Path, PathBuf};
use std::sync::{Arc, mpsc};
use std::time::Duration;

use aether_core::accounts::Accounts;
use aether_core::added::Added;
use aether_core::badges::BadgeBook;
use aether_core::reviews::ReviewBook;
use aether_core::stardust::StardustBook;
use aether_core::carry_over::{DATABASE, carry_over};
use aether_core::collections::Collections;
use aether_core::joins::Joins;
use aether_core::database::Database;
use aether_core::downloads::Downloads;
use aether_core::library::{ART, ART_SCHEME, Adapters, Library};
use aether_core::net::{ActivityLog, NetworkGate};
use aether_core::news::News;
use aether_core::guides::Guides;
use aether_core::news::games::GamesNews;
use aether_core::shared::{GameKind, StoreId};
use aether_core::settings::Settings;
use aether_core::shop::pictures::Pictures;
use aether_core::shop::wishlist::WishBook;
use aether_core::shop::{OpenAddress, Shop};
use aether_core::profile::Profiles;
use aether_core::programs::{self, Background, ThisDesktop};
use aether_core::recaps::RecapBook;
use aether_core::sessions::Sessions;
use aether_core::sounds::Sounds;
use aether_core::stores::own::OwnFiles;
use aether_core::start::{open_address, start_program};
use aether_core::time::real_clock;
use aether_core::unlocks::Unlocks;
use aether_core::update::Updates;
use aether_core::vault::{WindowsVault, electron};
use aether_core::{Result, stores};
use tauri::http::{Response, StatusCode, header};
use tauri::{App, AppHandle, Manager, RunEvent};

/// Which build this is. GitHub gives each one a higher number. Without one, Aether can't update itself.
const BUILD: Option<&str> = option_env!("AETHER_BUILD");
/// How long opening Aether can wait to hear about an update. If GitHub is slower, the Update button appears later instead.
const LONGEST_WAIT: Duration = Duration::from_millis(1500);
/// How often to look for open games, to time them.
const LOOK_FOR_GAMES: Duration = Duration::from_secs(3);
/// How often to look at the wishlist. The stores are only asked every few hours.
const LOOK_AT_PRICES: Duration = Duration::from_secs(60);

/// Everything the window can ask for.
pub struct Aether {
    pub settings: Arc<Settings>,
    pub sounds: Sounds,
    pub activity: Arc<ActivityLog>,
    pub gate: Arc<NetworkGate>,
    pub accounts: Arc<Accounts>,
    pub library: Arc<Library>,
    /// The files the owner added.
    pub own: Arc<OwnFiles>,
    pub collections: Arc<Collections>,
    pub downloads: Downloads,
    pub background: Arc<Background>,
    pub shop: Arc<Shop>,
    pub wishes: WishBook,
    pub news: News,
    pub games_news: GamesNews,
    pub guides: Guides,
    pub recaps: Arc<RecapBook>,
    pub badges: BadgeBook,
    pub stardust: StardustBook,
    pub reviews: ReviewBook,
    pub profiles: Arc<Profiles>,
    pub updates: Updates,
    pub open: OpenAddress,
    adapters: Adapters,
}

impl Aether {
    /// `folder` is where Aether keeps its own files, `older` is where the Electron version kept them, and `setups` is for updates.
    fn open(folder: &Path, older: &Path, setups: PathBuf) -> Result<Self> {
        // If this fails, Aether starts fresh. The older version's files are never changed.
        let _ = carry_over(older, folder, &|secret| electron::decrypt(older, secret), &WindowsVault);
        let db = std::fs::create_dir_all(folder).map_err(Into::into).and_then(|()| Database::open(&folder.join(DATABASE))).unwrap_or_else(|_| Database::unavailable());
        let settings = Arc::new(Settings::new(db.clone()));
        let activity = Arc::new(ActivityLog::new(db.clone()));
        #[cfg(not(feature = "rehearsal"))]
        let gate = Arc::new(NetworkGate::new(Arc::clone(&activity))?);
        #[cfg(feature = "rehearsal")]
        let gate = Arc::new(NetworkGate::sending(Arc::clone(&activity), rehearsal::github())?);
        gate.set_online(settings.online());

        let open: OpenAddress = Arc::new(open_address);
        let own = Arc::new(OwnFiles::new(db.clone(), folder, real_clock()));
        let adapters: Adapters = stores::on_this_pc(db.clone(), Arc::clone(&own));
        let accounts = Arc::new(Accounts::new(db.clone(), Arc::clone(&gate), Arc::clone(&adapters), Box::new(WindowsVault), real_clock()));
        let library = Arc::new(Library::new(Arc::clone(&adapters), accounts.clone(), Arc::clone(&open), Box::new(start_program)).timed_by(Sessions::new(db.clone(), real_clock())).joined_by(Joins::new(db.clone())).noticed_by(Added::new(db.clone(), real_clock())));
        let mine = Arc::clone(&library);
        let pictures = |host| Pictures::new(host, folder.join(format!("{host}-pictures")), Arc::clone(&gate));
        let shop = Arc::new(Shop::new(db.clone(), Arc::clone(&gate), &stores::FEEDS, pictures("shop"), Box::new(move || mine.by_every_name()), Arc::clone(&open), real_clock()));
        let collections = Arc::new(Collections::new(db.clone(), Arc::clone(&library)));
        // Nothing is asked about a hidden game.
        let (shown, for_sale) = (Arc::clone(&collections), Arc::clone(&shop));
        let on_steam = Box::new(move |name: &str| for_sale.id_at(StoreId::Steam, name));
        let games_news = GamesNews::new(db.clone(), Arc::clone(&gate), pictures("game-news"), Box::new(move || shown.games_to_show()), on_steam, Arc::clone(&open), real_clock());
        let found = Arc::clone(&library);
        let guides = Guides::new(Arc::clone(&gate), Arc::clone(&accounts), Box::new(move |game| found.copy_ids(game)), pictures("guide"), Arc::clone(&open), real_clock());
        let wishes = WishBook::new(Arc::clone(&shop), Arc::clone(&settings));
        let recaps = Arc::new(RecapBook::new(db.clone(), Arc::clone(&library), real_clock()));
        let news = News::new(db.clone(), Arc::clone(&gate), &stores::NEWS, pictures("news"), Arc::clone(&open), real_clock());
        let build = BUILD.and_then(|build| build.parse().ok()).unwrap_or(0);
        let updates = Updates::new(build, Arc::clone(&gate), Arc::clone(&settings), setups, Box::new(start_program), real_clock());
        let profiles = Arc::new(Profiles::new(db.clone(), Arc::clone(&settings), Arc::clone(&library), folder, real_clock()));
        let badges = BadgeBook::new(db.clone(), Arc::clone(&library), Arc::clone(&recaps), Arc::clone(&profiles), real_clock());
        let reviews = ReviewBook::new(db.clone(), Arc::clone(&library), real_clock());
        let stardust = StardustBook::new(db, Arc::clone(&library), Arc::clone(&profiles), real_clock());
        let sounds = Sounds::new(Arc::clone(&settings), folder);
        let background = Arc::new(Background::new(Arc::clone(&adapters), Box::new(ThisDesktop)));
        Ok(Self { settings, sounds, activity, gate, accounts, library, own, collections, downloads: Downloads::new(Arc::clone(&adapters), Arc::clone(&open)), background, shop, wishes, news, games_news, guides, recaps, badges, stardust, reviews, profiles, updates, open, adapters })
    }

    fn unlocks(&self) -> Unlocks {
        Unlocks::new(Arc::clone(&self.adapters), Arc::clone(&self.library), self.accounts.clone(), real_clock())
    }

    /// Lets the page show saved pictures without giving it any access to files.
    fn picture(&self, address: &str) -> Option<Vec<u8>> {
        let file = self
            .library
            .art_file(address)
            .or_else(|| self.downloads.art_file(address))
            .or_else(|| self.shop.pictures().file(address))
            .or_else(|| self.news.pictures().file(address))
            .or_else(|| self.games_news.pictures().file(address))
            .or_else(|| self.guides.pictures().file(address))
            .or_else(|| self.profiles.art_file(address))?;
        std::fs::read(file).ok()
    }
}

fn start(app: &mut App) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let paths = app.path();
    let aether = Arc::new(Aether::open(&paths.app_data_dir()?, &paths.data_dir()?.join("Aether"), paths.app_local_data_dir()?.join("update"))?);
    app.manage(Arc::clone(&aether));
    app.manage(store_window::Open::default());
    app.manage(popup::Popups::default());
    app.manage(overlay::Overlay::default());
    app.manage(tray::Tray::default());
    app.manage(file_picker::Drags::default());
    app.manage(tray::AskedPages::default());
    let app = app.handle();
    #[cfg(windows)]
    jump_list::write(app.config().identifier.clone());
    // The page hears this once it has loaded.
    let words: Vec<String> = std::env::args_os().map(|word| word.to_string_lossy().into_owned()).collect();
    if let Some(page) = tray::asked_for(words.iter().map(String::as_str)) {
        app.state::<tray::AskedPages>().say(page);
    }
    // Without its icon, closing the window closes Aether as it would with this turned off.
    tray::show(app, aether.settings.stay_in_tray());
    popup::watch(app, aether.unlocks());
    time_games(app, &aether);
    watch_prices(app, &aether);
    // If another program has the shortcut, Settings says so.
    overlay::listen(app, aether.settings.overlay());
    if !update_first(&aether) {
        window::open(app, &aether.settings)?;
        #[cfg(feature = "rehearsal")]
        rehearsal::open_store(app)?;
        return Ok(());
    }
    // Carries on without its window if that can't open, because the update may be what fixes it.
    let window = window::open_update(app, &aether.settings);
    install_update(app);
    window.or(Ok(()))
}

/// Times games for as long as Aether is open, even while its window is out of sight.
fn time_games(app: &AppHandle, aether: &Arc<Aether>) {
    let (app, library) = (app.clone(), Arc::clone(&aether.library));
    std::thread::spawn(move || {
        loop {
            let open = programs::with_windows();
            library.look_at(&open);
            overlay::keep_away(&app, library.keeps_overlay_away(&open));
            std::thread::sleep(LOOK_FOR_GAMES);
        }
    });
}

/// Says when a game on the wishlist costs less, or Epic gives any game away, for as long as Aether is open.
fn watch_prices(app: &AppHandle, aether: &Arc<Aether>) {
    let (app, aether) = (app.clone(), Arc::clone(aether));
    std::thread::spawn(move || {
        loop {
            // Waits first, because a pop-up needs Aether's own window to be open.
            std::thread::sleep(LOOK_AT_PRICES);
            let popups = aether.wishes.look(|| {
                let open = aether.library.running(&programs::with_windows());
                !open.is_empty() && aether.library.get().games.iter().any(|game| game.kind == GameKind::Game && open.iter().any(|one| one.id == game.id))
            });
            if !popups.is_empty() {
                popup::add(&app, popups);
            }
        }
    });
}

/// Whether there is an update the owner wants installed before Aether opens.
fn update_first(aether: &Arc<Aether>) -> bool {
    if !aether.settings.update_on_opening() {
        return false;
    }
    let (done, checked) = mpsc::channel();
    let aether = Arc::clone(aether);
    std::thread::spawn(move || {
        aether.updates.check(false);
        let _ = done.send(aether.updates.should_start_now());
    });
    checked.recv_timeout(LONGEST_WAIT).unwrap_or(false)
}

/// Downloads the update, then closes Aether so that its setup can replace it. The setup opens Aether again.
pub fn install_update(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        if app.state::<Arc<Aether>>().updates.install() {
            app.exit(0);
        } else if app.webview_windows().is_empty() {
            // There is no window to say what went wrong in, so just open Aether.
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Err(error) = window::open(&handle, &handle.state::<Arc<Aether>>().settings) {
                    cant_open(&*error);
                }
            });
        }
    });
}

/// Shows the real error too, so that a picture of the message is enough to find out what went wrong.
fn cant_open(error: &dyn std::error::Error) -> ! {
    #[cfg(windows)]
    let missing = !web_engine::is_installed();
    #[cfg(not(windows))]
    let missing = false;
    let fix = if missing {
        "This PC doesn’t have Microsoft Edge WebView2, which draws it. Run Aether’s setup again while you’re connected to the internet, and it will get WebView2 from Microsoft."
    } else {
        "Restart your PC and try again. If that doesn’t help, send a picture of this message to whoever looks after Aether."
    };
    window::explain(&format!("Aether couldn’t open its window.\n\n{fix}\n\nDetails: v{}, {error}", env!("CARGO_PKG_VERSION")));
    std::process::exit(1)
}

fn main() {
    // Aether's setup asks for this. Nothing opens, and nothing else runs.
    #[cfg(windows)]
    if std::env::args_os().nth(1).is_some_and(|asked| asked == "--refresh-logo") {
        if let Ok(program) = std::env::current_exe() {
            logo::refresh(&program);
        }
        return;
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, words, _| tray::reopen_at(app, tray::asked_for(words.iter().map(String::as_str)))))
        .register_asynchronous_uri_scheme_protocol(ART_SCHEME, |context, request, responder| {
            // A store's page must not be able to find out which games have pictures saved here.
            if store_window::is_store(context.webview_label()) {
                let mut refused = Response::new(Vec::new());
                *refused.status_mut() = StatusCode::FORBIDDEN;
                return responder.respond(refused);
            }
            let app = context.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                let address = format!("{ART}{}", request.uri().path().trim_start_matches('/'));
                let picture = app.try_state::<Arc<Aether>>().and_then(|aether| aether.picture(&address));
                let mut response = Response::new(picture.clone().unwrap_or_default());
                match picture {
                    Some(_) => {
                        response.headers_mut().insert(header::CONTENT_TYPE, header::HeaderValue::from_static("image/jpeg"));
                        // Lets Aether's own page look at the colours in a game's pictures. A store's page was refused above.
                        response.headers_mut().insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, header::HeaderValue::from_static("*"));
                    }
                    None => *response.status_mut() = StatusCode::NOT_FOUND,
                }
                responder.respond(response);
            });
        })
        .setup(|app| {
            if let Err(error) = start(app) {
                cant_open(&*error);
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
        Err(error) => cant_open(&error),
    }
}
