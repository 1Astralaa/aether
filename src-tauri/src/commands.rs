//! What the page can ask for. Each value it sends is checked here before anything uses it.

use std::collections::HashMap;
use std::sync::Arc;

use aether_core::collections::LONGEST_NAME;
use aether_core::makers::{self, Makers};
use aether_core::news::News;
use aether_core::profile;
use aether_core::programs;
use aether_core::recaps::Period;
use aether_core::reviews::LONGEST_REVIEW;
use aether_core::settings::Settings;
use aether_core::shared::{AccountCheck, ActionResult, AetherSettings, AskedPage, Badges, CollectionRules, Community, Drive, GameDetails, GuideList, GuidePage, JustPlayed, LibraryChange, FinishedDownload, GameDownload, FileDrag, GameNews, Guessing, Layout, LibraryScan, MakerCheck, MarkColour, MarkIcon, OrderedList, OverlayChoice, OverlayView, OwnChoice, OwnCover, PickResult, PlayDays, PlayYear, Popup, PopupChoice, PostPage, Profile, ProfileAchievements, Recap, Recaps, Review, ReviewChange, RunningGame, Room, ShelfChange, Shelves, ShownAchievement, Sound, Stardust, StardustChange, StoreCheck, StoreData, StoreId, StoreMaker, StoreNews, StorePage, TagCheck, TrophyStart, UpdateState, WaitingUpdate, Week, WishAlert, WishChange, Wishlist, Song, SongButton};
use aether_core::shop::{LONGEST_MAKER, LONGEST_SEARCH};
use aether_core::shop::tags;
use aether_core::stores::own;
use aether_core::themes::{read_theme_choice, read_zoom};
use aether_core::time;
use serde_json::Value;
use tauri::ipc::Invoke;
use tauri::{AppHandle, Manager, WebviewWindow, Wry};

use crate::{Aether, file_picker, install_update, music, overlay, popup, store_window, tray, window};

/// Longer than any real key, so a mistaken paste is refused before anything reads it.
const LONGEST_KEY: usize = 200;
/// Longer than any store's id for an account.
const LONGEST_ACCOUNT: usize = 64;
/// Longer than any store's id for a game or an achievement.
const LONGEST_ID: usize = 300;
/// More tags than this at once would leave nothing to show.
const MOST_TAGS: usize = 10;
/// A search that says all four stores is the longest there is.
const MOST_STORES: usize = 4;

/// More than Guess the game gives.
const MOST_GUESSES: usize = 10;

type Answer<T> = Result<T, &'static str>;

/// Does the work away from the thread that draws the window, so the window never freezes.
async fn work<T: Send + 'static>(app: AppHandle, job: impl FnOnce(&Aether) -> T + Send + 'static) -> Answer<T> {
    let aether = Arc::clone(app.state::<Arc<Aether>>().inner());
    tauri::async_runtime::spawn_blocking(move || job(&aether)).await.map_err(|_| "Something went wrong in Aether.")
}

#[tauri::command]
async fn get_library(app: AppHandle) -> Answer<LibraryScan> {
    work(app, |aether| aether.library.get()).await
}

#[tauri::command]
async fn scan(app: AppHandle) -> Answer<LibraryScan> {
    work(app, |aether| aether.library.scan()).await
}

/// Only games in the library can be joined, which is checked there.
#[tauri::command]
async fn join_games(app: AppHandle, game_id: String, other_id: String) -> Answer<LibraryChange> {
    work(app, move |aether| aether.library.join(&game_id, &other_id)).await
}

#[tauri::command]
async fn separate_game(app: AppHandle, game_id: String) -> Answer<LibraryChange> {
    work(app, move |aether| aether.library.separate(&game_id)).await
}

#[tauri::command]
async fn undo_joining(app: AppHandle, game_id: String) -> Answer<LibraryChange> {
    work(app, move |aether| aether.library.undo_joining(&game_id)).await
}

/// Shows Windows' file picker. The page hears what was chosen, but can't choose a file itself.
#[tauri::command]
async fn pick_file(app: AppHandle, window: WebviewWindow) -> Answer<PickResult> {
    #[cfg(windows)]
    let owner = window.hwnd().map_err(|_| "The window has gone.")?.0 as isize;
    #[cfg(not(windows))]
    let owner = {
        let _ = window;
        0
    };
    work(app, move |aether| match file_picker::ask(owner) {
        Ok(file) => file_picker::consider(aether, file),
        Err(problem) => PickResult { picked: None, problem: Some(problem.into()) },
    })
    .await
}

/// Answers when the owner next drags a file over the window, takes it away again or drops it. None if the page has asked again since.
#[tauri::command]
async fn next_drag(app: AppHandle) -> Answer<Option<FileDrag>> {
    let mut news = app.state::<file_picker::Drags>().next();
    Ok(news.recv().await)
}

/// Answers when the owner next opens a page from Aether's icon. None if the page has asked again since.
#[tauri::command]
async fn next_page(app: AppHandle) -> Answer<Option<AskedPage>> {
    let mut asked = app.state::<tray::AskedPages>().next();
    Ok(asked.recv().await)
}

/// The rest is checked where it's saved, once any spaces round it are gone.
fn read_own(choice: OwnChoice) -> Answer<OwnChoice> {
    let long = |words: &str, most: usize| words.encode_utf16().count() > most * 2;
    let large = matches!(&choice.cover, OwnCover::New { picture } if picture.len() > own::LARGEST_COVER_SENT);
    if long(&choice.name, own::LONGEST_NAME) || long(&choice.options, own::LONGEST_OPTIONS) || large { Err("Those details are too long.") } else { Ok(choice) }
}

/// Adds the file the owner picked last. `pick` says which one the page means, so it can't be any other.
#[tauri::command]
async fn add_own(app: AppHandle, pick: u64, choice: OwnChoice) -> Answer<LibraryChange> {
    let choice = read_own(choice)?;
    work(app, move |aether| aether.library.after_own(aether.own.add(pick, &choice))).await
}

/// `pick` is None to keep the same file.
#[tauri::command]
async fn change_own(app: AppHandle, game_id: String, pick: Option<u64>, choice: OwnChoice) -> Answer<LibraryChange> {
    let choice = read_own(choice)?;
    work(app, move |aether| aether.library.after_own(own_file(aether, &game_id).and_then(|id| aether.own.change(id, pick, &choice)))).await
}

/// Only takes it out of Aether. Gives its number, for putting it back.
#[tauri::command]
async fn remove_own(app: AppHandle, game_id: String) -> Answer<(Option<i64>, LibraryChange)> {
    work(app, move |aether| {
        let removed = own_file(aether, &game_id).and_then(|id| aether.own.set_removed(id, true));
        (removed.clone().ok(), aether.library.after_own(removed))
    })
    .await
}

#[tauri::command]
async fn restore_own(app: AppHandle, id: i64) -> Answer<LibraryChange> {
    work(app, move |aether| aether.library.after_own(aether.own.set_removed(id, false))).await
}

fn own_file(aether: &Aether, game_id: &str) -> Result<i64, String> {
    aether.library.own_file(game_id).ok_or_else(|| "Aether can’t find that game any more. Scan again in Settings.".into())
}

#[tauri::command]
async fn get_details(app: AppHandle, game_id: String, account: Option<String>) -> Answer<GameDetails> {
    let account = read_account(account)?;
    work(app, move |aether| {
        let mut details = aether.library.details(&game_id, account.as_deref());
        // Not every store saves these on this PC, so the Store's saved games fill in the rest.
        if let Some(name) = aether.library.name(&game_id) {
            let said = Makers { developers: details.developers, publishers: details.publishers };
            Makers { developers: details.developers, publishers: details.publishers } = said.or(aether.shop.makers_of(&name));
            details.tags = tags::joined([&details.tags[..], &aether.shop.tags_of(&name)]);
        }
        details
    })
    .await
}

/// Every game's tags, by its id, from what is saved on this PC.
#[tauri::command]
async fn get_tags(app: AppHandle) -> Answer<HashMap<String, Vec<&'static str>>> {
    work(app, |aether| aether.shop.add_tags(aether.library.names_and_tags())).await
}

/// The one name to list each game under, by its id, from what is saved on this PC. Leaves out games Aether doesn't know it for.
#[tauri::command]
async fn get_makers(app: AppHandle) -> Answer<HashMap<String, String>> {
    work(app, |aether| makers::headings(aether.shop.add_makers(aether.library.names_and_makers()))).await
}

#[tauri::command]
async fn get_store(app: AppHandle) -> Answer<Option<StoreData>> {
    work(app, |aether| aether.shop.get()).await
}

#[tauri::command]
async fn load_store(app: AppHandle, force: bool) -> Answer<StoreCheck> {
    work(app, move |aether| aether.shop.load(force)).await
}

#[tauri::command]
async fn more_from_store(app: AppHandle, stores: Vec<StoreId>) -> Answer<StoreCheck> {
    if stores.len() > MOST_STORES {
        return Err("Stores must be a short list.");
    }
    work(app, move |aether| aether.shop.more(&stores)).await
}

#[tauri::command]
async fn search_stores(app: AppHandle, words: String) -> Answer<StoreCheck> {
    if words.encode_utf16().count() > LONGEST_SEARCH {
        return Err("A search must be short text.");
    }
    work(app, move |aether| aether.shop.search(&words)).await
}

#[tauri::command]
async fn find_tagged(app: AppHandle, tags: Vec<String>, stores: Vec<StoreId>, next: bool) -> Answer<TagCheck> {
    if tags.len() > MOST_TAGS || stores.len() > MOST_STORES {
        return Err("Tags and stores must be short lists.");
    }
    let tags = tags.iter().map(|id| tags::find(id)).collect::<Option<Vec<_>>>().ok_or("That is not a tag Aether knows.")?;
    work(app, move |aether| aether.shop.tagged(&tags, &stores, next)).await
}

fn read_maker(name: String) -> Answer<String> {
    if name.encode_utf16().count() > LONGEST_MAKER { Err("A name must be short text.") } else { Ok(name) }
}

#[tauri::command]
async fn get_maker(app: AppHandle, name: String) -> Answer<StoreMaker> {
    let name = read_maker(name)?;
    work(app, move |aether| aether.shop.maker(&name)).await
}

#[tauri::command]
async fn find_maker(app: AppHandle, name: String, next: bool) -> Answer<MakerCheck> {
    let name = read_maker(name)?;
    work(app, move |aether| aether.shop.made_by(&name, next)).await
}

#[tauri::command]
async fn get_store_page(app: AppHandle, game_id: String) -> Answer<StorePage> {
    work(app, move |aether| aether.shop.page(&game_id)).await
}

/// Remembers that the owner looked at a game in the Store. Gives the last ones, newest first. Only a game for sale counts, which is checked there.
#[tauri::command]
async fn view_game(app: AppHandle, game_id: String) -> Answer<Vec<String>> {
    work(app, move |aether| aether.shop.view(&game_id)).await
}

#[tauri::command]
async fn forget_viewed(app: AppHandle) -> Answer<ActionResult> {
    work(app, |aether| aether.shop.forget_viewed()).await
}

#[tauri::command]
async fn find_elsewhere(app: AppHandle, game_id: String) -> Answer<StoreCheck> {
    work(app, move |aether| aether.shop.elsewhere(&game_id)).await
}

#[tauri::command]
async fn get_wishlist(app: AppHandle) -> Answer<Wishlist> {
    work(app, |aether| aether.wishes.get()).await
}

#[tauri::command]
async fn add_wish(app: AppHandle, game_id: String) -> Answer<WishChange> {
    work(app, move |aether| aether.wishes.add(&game_id)).await
}

#[tauri::command]
async fn remove_wish(app: AppHandle, id: i64) -> Answer<WishChange> {
    work(app, move |aether| aether.wishes.remove(id)).await
}

/// Puts back the game that was removed last.
#[tauri::command]
async fn restore_wish(app: AppHandle, id: i64) -> Answer<WishChange> {
    work(app, move |aether| aether.wishes.restore(id)).await
}

/// How high a price can be is checked where it's saved.
#[tauri::command]
async fn set_wish_alert(app: AppHandle, id: i64, alert: WishAlert) -> Answer<WishChange> {
    work(app, move |aether| aether.wishes.set_alert(id, alert)).await
}

#[tauri::command]
async fn check_wishes(app: AppHandle) -> Answer<WishChange> {
    work(app, |aether| aether.wishes.check(true)).await
}

#[tauri::command]
async fn wishes_seen(app: AppHandle) -> Answer<()> {
    work(app, |aether| aether.wishes.seen()).await
}

#[tauri::command]
async fn set_free_popups(app: AppHandle, on: bool) -> Answer<WishChange> {
    work(app, move |aether| aether.wishes.set_free_popups(on)).await
}

#[tauri::command]
async fn set_wish_popups(app: AppHandle, on: bool) -> Answer<WishChange> {
    work(app, move |aether| aether.wishes.set_popups(on)).await
}

#[tauri::command]
async fn play(app: AppHandle, game_id: String, store: Option<StoreId>) -> Answer<ActionResult> {
    work(app, move |aether| aether.library.play(&game_id, store)).await
}

#[tauri::command]
async fn get_shelves(app: AppHandle) -> Answer<Shelves> {
    work(app, |aether| aether.collections.get()).await
}

#[tauri::command]
async fn set_favourite(app: AppHandle, game_id: String, on: bool) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.set_favourite(&game_id, on)).await
}

/// Only games in the library can be hidden, which is checked there.
#[tauri::command]
async fn set_hidden(app: AppHandle, game_ids: Vec<String>, on: bool) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.set_hidden(&game_ids, on)).await
}

/// How many there can be is checked where it's saved.
#[tauri::command]
async fn set_pinned(app: AppHandle, game_id: String, on: bool) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.set_pinned(&game_id, on)).await
}

/// Puts a game at a place in Play next or the top 10, or takes it out.
#[tauri::command]
async fn place_game(app: AppHandle, list: OrderedList, game_id: String, at: Option<usize>) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.place(list, &game_id, at)).await
}

/// What the owner thinks of their games.
#[tauri::command]
async fn get_reviews(app: AppHandle) -> Answer<Vec<Review>> {
    work(app, |aether| aether.reviews.get()).await?.ok_or("The reviews can’t be read.")
}

/// With no rating and no words, it is deleted. The rest is checked where it's saved.
#[tauri::command]
async fn save_review(app: AppHandle, game_id: String, rating: Option<u8>, words: String) -> Answer<ReviewChange> {
    if words.encode_utf16().count() > LONGEST_REVIEW * 2 {
        return Err("That review is too long.");
    }
    work(app, move |aether| aether.reviews.save(&game_id, rating, &words)).await
}

#[tauri::command]
async fn delete_review(app: AppHandle, id: i64) -> Answer<ReviewChange> {
    work(app, move |aether| aether.reviews.delete(id)).await
}

#[tauri::command]
async fn restore_review(app: AppHandle, id: i64) -> Answer<ReviewChange> {
    work(app, move |aether| aether.reviews.restore(id)).await
}

/// How much room is left on each drive in this PC.
#[tauri::command]
async fn get_drives(app: AppHandle) -> Answer<Vec<Drive>> {
    work(app, |_| aether_core::drives::drives()).await
}

/// The name itself is checked where it's saved.
fn read_collection_name(name: String) -> Answer<String> {
    if name.encode_utf16().count() > LONGEST_NAME { Err("A collection’s name must be short text.") } else { Ok(name) }
}

#[tauri::command]
async fn create_collection(app: AppHandle, name: String, game_id: Option<String>) -> Answer<ShelfChange> {
    let name = read_collection_name(name)?;
    work(app, move |aether| aether.collections.create(&name, game_id.as_deref())).await
}

#[tauri::command]
async fn create_smart_collection(app: AppHandle, name: String) -> Answer<ShelfChange> {
    let name = read_collection_name(name)?;
    work(app, move |aether| aether.collections.create_smart(&name)).await
}

#[tauri::command]
async fn set_collection_rules(app: AppHandle, id: i64, rules: CollectionRules) -> Answer<ShelfChange> {
    // Files the owner added count as one more store.
    if rules.tags.len() > MOST_TAGS || rules.stores.len() > MOST_STORES + 1 {
        return Err("Tags and stores must be short lists.");
    }
    if rules.tags.iter().any(|id| tags::find(id).is_none()) {
        return Err("That is not a tag Aether knows.");
    }
    work(app, move |aether| aether.collections.set_rules(id, &rules)).await
}

#[tauri::command]
async fn rename_collection(app: AppHandle, id: i64, name: String) -> Answer<ShelfChange> {
    let name = read_collection_name(name)?;
    work(app, move |aether| aether.collections.rename(id, &name)).await
}

#[tauri::command]
async fn mark_collection(app: AppHandle, id: i64, colour: Option<MarkColour>, icon: Option<MarkIcon>) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.mark(id, colour, icon)).await
}

#[tauri::command]
async fn delete_collection(app: AppHandle, id: i64) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.delete(id)).await
}

/// Puts back the collection that was deleted last.
#[tauri::command]
async fn restore_collection(app: AppHandle, id: i64) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.restore(id)).await
}

#[tauri::command]
async fn set_in_collection(app: AppHandle, id: i64, game_id: String, on: bool) -> Answer<ShelfChange> {
    work(app, move |aether| aether.collections.put(id, &game_id, on)).await
}

#[tauri::command]
async fn get_running(app: AppHandle) -> Answer<Vec<RunningGame>> {
    work(app, |aether| aether.library.look_at(&programs::with_windows())).await
}

/// Leaves out a game the owner has hidden.
#[tauri::command]
async fn get_just_played(app: AppHandle) -> Answer<Option<JustPlayed>> {
    work(app, |aether| aether.library.just_played().filter(|played| !aether.collections.get().hidden.contains(&played.game))).await
}

#[tauri::command]
async fn just_played_seen(app: AppHandle, ended: String) -> Answer<()> {
    let ended = time::parse(&ended).ok_or("That isn’t a time.")?;
    work(app, move |aether| aether.library.just_played_seen(ended)).await
}

#[tauri::command]
async fn install(app: AppHandle, game_id: String) -> Answer<ActionResult> {
    work(app, move |aether| aether.library.install(&game_id)).await
}

/// The store does it, and only once the owner has said yes in Aether.
#[tauri::command]
async fn uninstall(app: AppHandle, game_id: String, store: StoreId) -> Answer<ActionResult> {
    work(app, move |aether| aether.library.uninstall(&game_id, store)).await
}

#[tauri::command]
async fn get_downloads(app: AppHandle) -> Answer<Vec<GameDownload>> {
    use aether_core::library::OwnedGames;
    work(app, |aether| {
        let mut downloads = aether.downloads.get();
        downloads.retain(|download| !aether.accounts.is_hidden(download.store));
        downloads
    })
    .await
}

/// The installed games whose stores have an update for them.
#[tauri::command]
async fn get_waiting_updates(app: AppHandle) -> Answer<Vec<WaitingUpdate>> {
    work(app, |aether| aether.library.waiting_updates()).await
}

/// What the stores have finished downloading today.
#[tauri::command]
async fn get_finished_downloads(app: AppHandle) -> Answer<Vec<FinishedDownload>> {
    use aether_core::library::OwnedGames;
    work(app, |aether| {
        let mut finished = aether.downloads.finished_today(time::now());
        finished.retain(|one| !aether.accounts.is_hidden(one.store));
        finished
    })
    .await
}

/// Puts Aether back in front, and the store's window in the tray, once a store has started a download the owner asked for here.
#[tauri::command]
async fn come_forward(app: AppHandle) -> Answer<()> {
    work(app.clone(), |aether| {
        if !aether.background.send_to_tray() {
            Arc::clone(&aether.background).keep_looking();
        }
    })
    .await?;
    window::bring_forward(&app);
    Ok(())
}

#[tauri::command]
async fn open_downloads(app: AppHandle, store: StoreId) -> Answer<ActionResult> {
    work(app, move |aether| aether.downloads.open_page(store)).await
}

#[tauri::command]
async fn buy(app: AppHandle, game_id: String, store: StoreId) -> Answer<ActionResult> {
    let checked = work(app.clone(), move |aether| {
        if aether.accounts.is_missing(store) {
            return Err(ActionResult::failed(format!("Connect {} in Settings first, then buy from it here.", store.name())));
        }
        aether.shop.checkout(&game_id, store)
    });
    let (page, opened) = match checked.await? {
        Ok(found) => found,
        Err(problem) => return Ok(problem),
    };
    match on_main_thread(&app, move |app| store_window::open(app, store, &page).is_ok()).await {
        Ok(()) => Ok(opened),
        Err(_) => Ok(ActionResult::failed(format!("{}’s window didn’t open. Try again, or open the page in your browser.", store.name()))),
    }
}

#[tauri::command]
async fn buy_in_browser(app: AppHandle, game_id: String, store: StoreId) -> Answer<ActionResult> {
    work(app, move |aether| aether.shop.buy_in_browser(&game_id, store)).await
}

/// Answers once a store's window has closed, so that the page can look for anything bought in it.
#[tauri::command]
async fn store_closed(app: AppHandle, store: StoreId) -> Answer<()> {
    let closed = app.state::<store_window::Open>().closed(store);
    if let Some(mut closed) = closed {
        closed.recv().await;
    }
    Ok(())
}

#[tauri::command]
async fn sign_out_of_stores(app: AppHandle) -> Answer<ActionResult> {
    let handle = app.clone();
    work(app, move |_| {
        if store_window::forget(&handle) {
            ActionResult::worked("Signed out of every store window. Your games and connected accounts are unchanged.")
        } else {
            ActionResult::failed("Aether couldn’t delete every sign-in. Close Aether, open it again, then press Sign out once more.")
        }
    })
    .await
}

#[tauri::command]
async fn get_news(app: AppHandle) -> Answer<Vec<StoreNews>> {
    work(app, |aether| News::get(&aether.news)).await
}

#[tauri::command]
async fn load_news(app: AppHandle, force: bool) -> Answer<Vec<StoreNews>> {
    work(app, move |aether| aether.news.load(force)).await
}

#[tauri::command]
async fn open_sale(app: AppHandle, store: StoreId) -> Answer<ActionResult> {
    work(app, move |aether| aether.news.open_sale(store)).await
}

#[tauri::command]
async fn open_sale_game(app: AppHandle, store: StoreId, game_id: String) -> Answer<ActionResult> {
    work(app, move |aether| aether.news.open_game(store, &game_id)).await
}

#[tauri::command]
async fn get_game_news(app: AppHandle) -> Answer<GameNews> {
    work(app, |aether| aether.games_news.get()).await
}

#[tauri::command]
async fn load_game_news(app: AppHandle, force: bool) -> Answer<GameNews> {
    work(app, move |aether| aether.games_news.load(force)).await
}

/// A whole post, or None if it's no longer saved.
#[tauri::command]
async fn get_game_post(app: AppHandle, post_id: String) -> Answer<Option<PostPage>> {
    work(app, move |aether| aether.games_news.read(&post_id)).await
}

/// Opens a link by its number, so the page can't choose an address.
#[tauri::command]
async fn open_post_link(app: AppHandle, post_id: String, link: usize) -> Answer<ActionResult> {
    work(app, move |aether| aether.games_news.open_link(&post_id, link)).await
}

/// Only opens a post that Steam itself listed, which is checked where they are kept.
#[tauri::command]
async fn open_game_post(app: AppHandle, post_id: String) -> Answer<ActionResult> {
    work(app, move |aether| aether.games_news.open(&post_id)).await
}

/// Guides about a game, or the ones that fit some words. Only asks about a game in the library.
#[tauri::command]
async fn get_guides(app: AppHandle, game_id: String, words: String) -> Answer<GuideList> {
    if words.encode_utf16().count() > LONGEST_SEARCH {
        return Err("A search must be short text.");
    }
    work(app, move |aether| aether.guides.list(&game_id, &words)).await
}

/// Only reads a guide that Steam itself listed, like the two below.
#[tauri::command]
async fn read_guide(app: AppHandle, guide_id: String) -> Answer<GuidePage> {
    work(app, move |aether| aether.guides.read(&guide_id)).await
}

#[tauri::command]
async fn open_guide(app: AppHandle, guide_id: String) -> Answer<ActionResult> {
    work(app, move |aether| aether.guides.open(&guide_id)).await
}

/// Opens a link by its number, so the page can't choose an address.
#[tauri::command]
async fn open_guide_link(app: AppHandle, guide_id: String, link: usize) -> Answer<ActionResult> {
    work(app, move |aether| aether.guides.open_link(&guide_id, link)).await
}

#[tauri::command]
async fn open_community(app: AppHandle, game_id: String, part: Community) -> Answer<ActionResult> {
    work(app, move |aether| aether.guides.open_community(&game_id, part)).await
}

#[tauri::command]
async fn get_settings(app: AppHandle) -> Answer<AetherSettings> {
    let handle = app.clone();
    work(app, move |aether| AetherSettings {
        theme: aether.settings.theme(),
        seasonal: aether.settings.seasonal(),
        game_colours: aether.settings.game_colours(),
        zoom: aether.settings.zoom(),
        online: aether.gate.online(),
        activity: aether.activity.list(),
        accounts: aether.accounts.list(),
        show_accounts: aether.settings.show_accounts(),
        stay_in_tray: aether.settings.stay_in_tray(),
        menu_sounds: aether.settings.menu_sounds(),
        popups: aether.settings.popups(),
        sound: aether.settings.sound(),
        overlay: handle.state::<overlay::Overlay>().state(aether.settings.overlay()),
        layout: aether.settings.layout(),
        showcased: aether.settings.showcased(),
        wearing: aether.stardust.used(),
    })
    .await
}

#[tauri::command]
async fn save_theme(app: AppHandle, window: WebviewWindow, choice: Value) -> Answer<ActionResult> {
    let choice = read_theme_choice(&choice).ok_or("That is not a theme Aether knows.")?;
    let result = work(app, move |aether| aether.settings.save_theme(choice)).await?;
    repaint(window).await?;
    Ok(result)
}

/// Turns matching each game's colours on or off.
#[tauri::command]
async fn set_game_colours(app: AppHandle, on: bool) -> Answer<ActionResult> {
    work(app, move |aether| aether.settings.save_game_colours(on)).await
}

/// Turns the seasonal themes on or off.
#[tauri::command]
async fn set_seasonal(app: AppHandle, window: WebviewWindow, on: bool) -> Answer<ActionResult> {
    let result = work(app, move |aether| aether.settings.save_seasonal(on)).await?;
    repaint(window).await?;
    Ok(result)
}

/// Gives the window today's colours. The page asks for this when a season starts or ends while Aether is open.
#[tauri::command]
async fn repaint(window: WebviewWindow) -> Answer<()> {
    window::paint(&window, &window.state::<Arc<Aether>>().settings);
    Ok(())
}

/// Changes how Home and the Library are arranged. A part Aether doesn't know is refused before it gets here.
#[tauri::command]
async fn save_layout(app: AppHandle, layout: Layout) -> Answer<ActionResult> {
    work(app, move |aether| aether.settings.save_layout(layout)).await
}

/// Stops Nimbus showing what's new in this version by itself again.
#[tauri::command]
async fn showcase_seen(app: AppHandle) -> Answer<()> {
    work(app, |aether| aether.settings.save_showcased()).await
}

#[tauri::command]
async fn set_zoom(app: AppHandle, window: WebviewWindow, percent: Value) -> Answer<ActionResult> {
    let percent = read_zoom(&percent).ok_or("That is not a zoom Aether knows.")?;
    window::zoom(&window, percent);
    work(app, move |aether| Settings::save_zoom(&aether.settings, percent)).await
}

#[tauri::command]
async fn set_online(app: AppHandle, online: bool) -> Answer<ActionResult> {
    let handle = app.clone();
    work(app, move |aether| {
        aether.gate.set_online(online);
        if !online {
            store_window::close_all(&handle);
        }
        aether.settings.save_online(online)
    })
    .await
}

#[tauri::command]
async fn set_show_accounts(app: AppHandle, on: bool) -> Answer<ActionResult> {
    work(app, move |aether| aether.settings.save_show_accounts(on)).await
}

/// Whether closing the window leaves Aether running in the tray.
#[tauri::command]
async fn set_stay_in_tray(app: AppHandle, on: bool) -> Answer<ActionResult> {
    let shown = on_main_thread(&app, move |app| tray::show(app, on)).await.is_ok();
    if on && !shown {
        return Ok(ActionResult::failed("Windows didn’t show Aether’s icon in the tray, so closing the window still closes Aether. Try again."));
    }
    work(app, move |aether| aether.settings.save_stay_in_tray(on)).await
}

#[tauri::command]
async fn set_menu_sounds(app: AppHandle, on: bool) -> Answer<ActionResult> {
    work(app, move |aether| aether.settings.save_menu_sounds(on)).await
}

/// How Guess the game is going. None if it was never played.
#[tauri::command]
async fn get_guessing(app: AppHandle) -> Answer<Option<Guessing>> {
    work(app, |aether| aether.settings.guessing()).await
}

#[tauri::command]
async fn save_guessing(app: AppHandle, guessing: Guessing) -> Answer<ActionResult> {
    let days = [Some(&guessing.day), guessing.solved.as_ref()];
    if days.iter().flatten().any(|day| day.len() != 10) || guessing.guesses.len() > MOST_GUESSES || guessing.guesses.iter().chain([&guessing.game]).any(|id| id.len() > LONGEST_ID) {
        return Err("That isn’t a guess.");
    }
    work(app, move |aether| aether.settings.save_guessing(&guessing)).await
}

#[tauri::command]
async fn set_popups(app: AppHandle, choice: PopupChoice) -> Answer<ActionResult> {
    work(app, move |aether| aether.settings.save_popups(choice)).await
}

/// Changes the pop-ups' sound, and plays it so that the owner can hear what they chose.
#[tauri::command]
async fn choose_sound(app: AppHandle, sound: Sound) -> Answer<ActionResult> {
    work(app, move |aether| heard(aether, aether.sounds.choose(sound))).await
}

/// Keeps a copy of the owner's own sound for the pop-ups, and plays it. The page has already read their file.
#[tauri::command]
async fn add_sound(app: AppHandle, name: String, samples: String) -> Answer<ActionResult> {
    work(app, move |aether| heard(aether, aether.sounds.add(&name, &samples))).await
}

/// Changes how loud the pop-ups' sound is, out of 100, and plays it.
#[tauri::command]
async fn set_sound_volume(app: AppHandle, volume: u8) -> Answer<ActionResult> {
    work(app, move |aether| heard(aether, aether.sounds.set_volume(volume))).await
}

fn heard(aether: &Aether, result: ActionResult) -> ActionResult {
    if result.ok {
        popup::play_sound(aether);
    }
    result
}

/// Shows an invented achievement, so the owner can see where they appear and hear the sound.
#[tauri::command]
async fn test_popup(app: AppHandle) -> Answer<()> {
    let example = Popup { title: "First steps".into(), description: "See what an achievement looks like".into(), game: "Example".into(), picture: None, price: false };
    popup::add(&app, vec![example]);
    Ok(())
}

/// Asked by the pop-up's own window. None means that it's about to close.
#[tauri::command]
async fn next_popup(app: AppHandle, window: WebviewWindow) -> Answer<Option<Popup>> {
    work(app.clone(), move |aether| popup::next(&app.state::<popup::Popups>(), aether, &window)).await
}

/// Turns the overlay on or off, or changes its shortcut.
#[tauri::command]
async fn set_overlay(app: AppHandle, choice: OverlayChoice) -> Answer<ActionResult> {
    work(app.clone(), move |aether| {
        let saved = aether.settings.save_overlay(choice);
        let listening = overlay::listen(&app, choice);
        if listening.ok { saved } else { listening }
    })
    .await
}

/// Opens the overlay over Aether, so the owner can see what it looks like.
#[tauri::command]
async fn try_overlay(app: AppHandle) -> Answer<()> {
    if overlay::show(&app) { Ok(()) } else { Err("The overlay stays closed while a Riot game is open.") }
}

/// Asked by the overlay's own window. None means that it's about to close.
#[tauri::command]
async fn get_overlay(app: AppHandle, window: WebviewWindow) -> Answer<Option<OverlayView>> {
    work(app.clone(), move |aether| overlay::view(&app, aether, window.label())).await
}

/// The overlay's page has something in it, so its window can be seen.
#[tauri::command]
async fn show_overlay(app: AppHandle, window: WebviewWindow) -> Answer<()> {
    overlay::appear(&app, &window);
    Ok(())
}

/// Closes the overlay, and goes to Aether or back to the game.
#[tauri::command]
async fn close_overlay(app: AppHandle, window: WebviewWindow, to_aether: bool) -> Answer<()> {
    overlay::close(&app, window.label(), if to_aether { overlay::Then::Aether } else { overlay::Then::Back });
    Ok(())
}

/// What is playing in Spotify or another program. `player` is the one already shown, if any.
#[tauri::command]
async fn get_song(app: AppHandle, player: Option<String>) -> Answer<Option<Song>> {
    work(app, move |_| music::playing(player.as_deref())).await
}

/// Presses a button of the program that is playing. False if it didn't listen, or has closed.
#[tauri::command]
async fn press_song_button(app: AppHandle, player: String, button: SongButton) -> Answer<bool> {
    work(app, move |_| music::press(&player, button)).await
}

/// Whether there is such an account is checked where it's used.
fn read_account(account: Option<String>) -> Answer<Option<String>> {
    let fits = |id: &String| (1..=LONGEST_ACCOUNT).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_alphanumeric());
    if account.as_ref().is_none_or(fits) { Ok(account) } else { Err("That is not an account.") }
}

#[tauri::command]
async fn connect_store(app: AppHandle, store: StoreId, key: String, account: Option<String>) -> Answer<ActionResult> {
    if key.len() > LONGEST_KEY {
        return Err("A key must be short text.");
    }
    let account = read_account(account)?;
    work(app, move |aether| {
        let result = aether.accounts.connect(store, &key, account.as_deref());
        if result.ok {
            aether.library.scan_again();
        }
        result
    })
    .await
}

#[tauri::command]
async fn disconnect_store(app: AppHandle, store: StoreId, account: Option<String>) -> Answer<ActionResult> {
    let account = read_account(account)?;
    work(app, move |aether| {
        let result = aether.accounts.disconnect(store, account.as_deref());
        aether.library.scan_again();
        result
    })
    .await
}

#[tauri::command]
async fn show_installed(app: AppHandle, store: StoreId) -> Answer<ActionResult> {
    work(app, move |aether| {
        let result = aether.accounts.show_installed(store);
        aether.library.scan_again();
        result
    })
    .await
}

#[tauri::command]
async fn open_key_page(app: AppHandle, store: StoreId) -> Answer<ActionResult> {
    work(app, move |aether| {
        let page = aether.accounts.key_page(store).ok_or("That store has no page for making a key.")?;
        Ok(match (aether.open)(page) {
            Ok(()) => ActionResult::worked(format!("Opened {}’s key page in your browser.", store.name())),
            Err(_) => ActionResult::failed(format!("The page didn’t open. In your browser, go to {page}")),
        })
    })
    .await?
}

#[tauri::command]
async fn refresh_accounts(app: AppHandle, force: bool) -> Answer<AccountCheck> {
    work(app, move |aether| {
        let result = aether.accounts.refresh(force);
        if result.checked {
            aether.library.scan_again();
        }
        result
    })
    .await
}

#[tauri::command]
async fn get_recaps(app: AppHandle) -> Answer<Recaps> {
    work(app, |aether| aether.recaps.list()).await
}

fn read_recap(id: &str) -> Answer<Period> {
    Period::read(id).ok_or("That is not a recap.")
}

#[tauri::command]
async fn get_recap(app: AppHandle, id: String) -> Answer<Option<Recap>> {
    let period = read_recap(&id)?;
    work(app, move |aether| aether.recaps.get(period)).await
}

#[tauri::command]
async fn get_week(app: AppHandle) -> Answer<Week> {
    work(app, |aether| aether.recaps.week()).await
}

#[tauri::command]
async fn get_play_year(app: AppHandle) -> Answer<PlayYear> {
    work(app, |aether| aether.recaps.year()).await
}

/// One game's play today and in the 13 days before. A game that isn't in the library has none.
#[tauri::command]
async fn get_play_days(app: AppHandle, game_id: String) -> Answer<PlayDays> {
    work(app, move |aether| aether.recaps.play_days(&game_id)).await
}

/// Stops a recap filling the window by itself again.
#[tauri::command]
async fn recap_shown(app: AppHandle, id: String) -> Answer<()> {
    let period = read_recap(&id)?;
    work(app, move |aether| aether.recaps.shown(period)).await
}

#[tauri::command]
async fn get_profile(app: AppHandle) -> Answer<Profile> {
    work(app, |aether| aether.profiles.get()).await
}

#[tauri::command]
async fn get_profile_achievements(app: AppHandle) -> Answer<ProfileAchievements> {
    work(app, |aether| aether.profiles.achievements()).await
}

/// How far the owner is towards each badge. This also writes down any that have just been earned.
#[tauri::command]
async fn get_badges(app: AppHandle) -> Answer<Badges> {
    work(app, |aether| aether.badges.look()).await
}

/// How much stardust Nimbus has, and what it can unlock. This also counts any new achievements.
#[tauri::command]
async fn get_stardust(app: AppHandle) -> Answer<Stardust> {
    work(app, |aether| aether.stardust.look()).await
}

/// Spends stardust on something for Nimbus. Whether it exists and there is enough is checked where it's saved.
#[tauri::command]
async fn unlock_item(app: AppHandle, id: String) -> Answer<StardustChange> {
    work(app, move |aether| aether.stardust.unlock(&id)).await
}

/// Gives back what the last thing unlocked cost.
#[tauri::command]
async fn undo_unlock(app: AppHandle) -> Answer<StardustChange> {
    work(app, |aether| aether.stardust.undo()).await
}

/// Puts on or takes off something that is unlocked.
#[tauri::command]
async fn use_item(app: AppHandle, id: String, on: bool) -> Answer<StardustChange> {
    work(app, move |aether| aether.stardust.put(&id, on)).await
}

#[tauri::command]
async fn get_achievement_progress(app: AppHandle) -> Answer<Vec<TrophyStart>> {
    work(app, |aether| aether.profiles.progress()).await
}

#[tauri::command]
async fn get_room(app: AppHandle) -> Answer<Room> {
    work(app, |aether| aether.profiles.room()).await
}

/// Puts achievements up in Nimbus's room, or lets Aether pick them if `chosen` is None.
#[tauri::command]
async fn show_in_room(app: AppHandle, chosen: Option<Vec<ShownAchievement>>) -> Answer<ActionResult> {
    // Whether they are there and unlocked is checked where they're saved.
    if chosen.iter().flatten().any(|one| one.game_id.len() > LONGEST_ID || one.id.len() > LONGEST_ID) || chosen.as_ref().is_some_and(|all| all.len() > profile::FRAMES * 2) {
        return Err("Those aren’t achievements.");
    }
    work(app, move |aether| aether.profiles.show(chosen)).await
}

/// An empty name takes it away.
#[tauri::command]
async fn rename_profile(app: AppHandle, name: String) -> Answer<ActionResult> {
    // The rest is checked where it's saved, once any spaces round it are gone.
    if name.encode_utf16().count() > profile::LONGEST_NAME * 2 {
        return Err("A name must be short text.");
    }
    work(app, move |aether| aether.profiles.rename(&name)).await
}

/// An empty status takes it away.
#[tauri::command]
async fn set_status(app: AppHandle, status: String) -> Answer<ActionResult> {
    // The rest is checked where it's saved, as a name is.
    if status.encode_utf16().count() > profile::LONGEST_STATUS * 2 {
        return Err("A status must be short text.");
    }
    work(app, move |aether| aether.profiles.say(&status)).await
}

/// Uses one of Aether's pictures, or the owner's own if `picture` is None.
#[tauri::command]
async fn choose_picture(app: AppHandle, picture: Option<String>) -> Answer<ActionResult> {
    work(app, move |aether| aether.profiles.choose(picture.as_deref())).await
}

/// Keeps a copy of the owner's own picture, and uses it. The page has already read their file.
#[tauri::command]
async fn add_picture(app: AppHandle, picture: String) -> Answer<ActionResult> {
    work(app, move |aether| aether.profiles.add(&picture)).await
}

#[tauri::command]
async fn get_update(app: AppHandle) -> Answer<UpdateState> {
    work(app, |aether| aether.updates.state()).await
}

#[tauri::command]
async fn check_for_update(app: AppHandle, force: bool) -> Answer<UpdateState> {
    work(app, move |aether| aether.updates.check(force)).await
}

/// Closes Aether's window and shows the small one, which the update runs behind.
#[tauri::command]
async fn start_update(app: AppHandle) -> Answer<()> {
    swap(&app, true).await?;
    install_update(&app);
    Ok(())
}

/// Goes back to Aether after an update that didn't work.
#[tauri::command]
async fn leave_update(app: AppHandle) -> Answer<()> {
    swap(&app, false).await
}

#[tauri::command]
async fn set_update_on_opening(app: AppHandle, on: bool) -> Answer<ActionResult> {
    work(app, move |aether| aether.settings.save_update_on_opening(on)).await
}

async fn swap(app: &AppHandle, to_update: bool) -> Answer<()> {
    on_main_thread(app, move |app| window::swap(app, to_update).is_ok()).await
}

/// Windows can only be opened from the thread that draws them. `open` says whether it worked.
async fn on_main_thread(app: &AppHandle, open: impl FnOnce(&AppHandle) -> bool + Send + 'static) -> Answer<()> {
    const FAILED: &str = "The window couldn’t open.";
    let (done, mut opened) = tauri::async_runtime::channel(1);
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let _ = done.try_send(open(&handle));
    })
    .map_err(|_| FAILED)?;
    if opened.recv().await == Some(true) { Ok(()) } else { Err(FAILED) }
}

pub fn all() -> impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        get_library,
        scan,
        pick_file,
        next_drag,
        next_page,
        add_own,
        change_own,
        remove_own,
        restore_own,
        get_details,
        get_tags,
        get_makers,
        get_store,
        load_store,
        more_from_store,
        search_stores,
        find_tagged,
        get_maker,
        find_maker,
        get_store_page,
        view_game,
        forget_viewed,
        find_elsewhere,
        get_wishlist,
        add_wish,
        remove_wish,
        restore_wish,
        set_wish_alert,
        check_wishes,
        wishes_seen,
        set_wish_popups,
        set_free_popups,
        play,
        get_shelves,
        set_favourite,
        set_hidden,
        set_pinned,
        place_game,
        get_reviews,
        save_review,
        delete_review,
        restore_review,
        get_drives,
        join_games,
        separate_game,
        undo_joining,
        create_collection,
        create_smart_collection,
        set_collection_rules,
        rename_collection,
        mark_collection,
        delete_collection,
        restore_collection,
        set_in_collection,
        get_running,
        get_just_played,
        just_played_seen,
        install,
        uninstall,
        get_downloads,
        get_finished_downloads,
        get_waiting_updates,
        come_forward,
        open_downloads,
        buy,
        buy_in_browser,
        store_closed,
        sign_out_of_stores,
        get_news,
        load_news,
        open_sale,
        open_sale_game,
        get_game_news,
        load_game_news,
        open_game_post,
        get_guides,
        read_guide,
        open_guide,
        open_guide_link,
        open_community,
        get_game_post,
        open_post_link,
        get_settings,
        save_theme,
        set_seasonal,
        set_game_colours,
        repaint,
        save_layout,
        showcase_seen,
        set_zoom,
        set_online,
        connect_store,
        disconnect_store,
        show_installed,
        open_key_page,
        refresh_accounts,
        get_recaps,
        get_recap,
        recap_shown,
        get_week,
        get_play_year,
        get_play_days,
        get_profile,
        get_profile_achievements,
        get_badges,
        get_stardust,
        unlock_item,
        undo_unlock,
        use_item,
        get_achievement_progress,
        get_room,
        show_in_room,
        rename_profile,
        set_status,
        choose_picture,
        add_picture,
        get_update,
        check_for_update,
        start_update,
        leave_update,
        set_update_on_opening,
        set_show_accounts,
        set_stay_in_tray,
        set_menu_sounds,
        get_guessing,
        save_guessing,
        set_popups,
        choose_sound,
        add_sound,
        set_sound_volume,
        test_popup,
        next_popup,
        set_overlay,
        try_overlay,
        get_overlay,
        show_overlay,
        close_overlay,
        get_song,
        press_song_button,
    ]
}
