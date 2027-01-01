import { invoke } from '@tauri-apps/api/core';
import type { AetherBridge, OverlayBridge, PopupBridge, UpdateBridge } from '../../shared/home';

declare global {
  interface Window {
    /** Only there in the older version, which runs on Electron. */
    aether?: AetherBridge;
  }
}

/** Asks Aether's engine, which is written in Rust. Each name matches one in src-tauri/src/commands.rs. */
export const rustBridge: AetherBridge = {
  getLibrary: () => invoke('get_library'),
  scan: () => invoke('scan'),
  getDetails: (gameId, account) => invoke('get_details', { gameId, account }),
  getTags: () => invoke('get_tags'),
  getMakers: () => invoke('get_makers'),
  getStore: () => invoke('get_store'),
  loadStore: (force) => invoke('load_store', { force }),
  moreFromStore: (stores) => invoke('more_from_store', { stores }),
  searchStores: (words) => invoke('search_stores', { words }),
  findTagged: (tags, stores, next) => invoke('find_tagged', { tags, stores, next }),
  getMaker: (name) => invoke('get_maker', { name }),
  findMaker: (name, next) => invoke('find_maker', { name, next }),
  getStorePage: (gameId) => invoke('get_store_page', { gameId }),
  viewGame: (gameId) => invoke('view_game', { gameId }),
  forgetViewed: () => invoke('forget_viewed'),
  findElsewhere: (gameId) => invoke('find_elsewhere', { gameId }),
  getWishlist: () => invoke('get_wishlist'),
  addWish: (gameId) => invoke('add_wish', { gameId }),
  removeWish: (id) => invoke('remove_wish', { id }),
  restoreWish: (id) => invoke('restore_wish', { id }),
  setWishAlert: (id, alert) => invoke('set_wish_alert', { id, alert }),
  checkWishes: () => invoke('check_wishes'),
  wishesSeen: () => invoke('wishes_seen'),
  setWishPopups: (on) => invoke('set_wish_popups', { on }),
  setFreePopups: (on) => invoke('set_free_popups', { on }),
  play: (gameId, store) => invoke('play', { gameId, store }),
  getRunning: () => invoke('get_running'),
  getJustPlayed: () => invoke('get_just_played'),
  justPlayedSeen: (ended) => invoke('just_played_seen', { ended }),
  getShelves: () => invoke('get_shelves'),
  setFavourite: (gameId, on) => invoke('set_favourite', { gameId, on }),
  setHidden: (gameIds, on) => invoke('set_hidden', { gameIds, on }),
  setPinned: (gameId, on) => invoke('set_pinned', { gameId, on }),
  placeGame: (list, gameId, at) => invoke('place_game', { list, gameId, at }),
  getReviews: () => invoke('get_reviews'),
  saveReview: (gameId, rating, words) => invoke('save_review', { gameId, rating, words }),
  deleteReview: (id) => invoke('delete_review', { id }),
  restoreReview: (id) => invoke('restore_review', { id }),
  getGuessing: () => invoke('get_guessing'),
  saveGuessing: (guessing) => invoke('save_guessing', { guessing }),
  setMenuSounds: (on) => invoke('set_menu_sounds', { on }),
  joinGames: (gameId, otherId) => invoke('join_games', { gameId, otherId }),
  separateGame: (gameId) => invoke('separate_game', { gameId }),
  undoJoining: (gameId) => invoke('undo_joining', { gameId }),
  pickFile: () => invoke('pick_file'),
  nextDrag: () => invoke('next_drag'),
  nextPage: () => invoke('next_page'),
  addOwn: (pick, choice) => invoke('add_own', { pick, choice }),
  changeOwn: (gameId, pick, choice) => invoke('change_own', { gameId, pick, choice }),
  removeOwn: (gameId) => invoke('remove_own', { gameId }),
  restoreOwn: (id) => invoke('restore_own', { id }),
  createCollection: (name, gameId) => invoke('create_collection', { name, gameId }),
  createSmartCollection: (name) => invoke('create_smart_collection', { name }),
  setCollectionRules: (id, rules) => invoke('set_collection_rules', { id, rules }),
  renameCollection: (id, name) => invoke('rename_collection', { id, name }),
  markCollection: (id, colour, icon) => invoke('mark_collection', { id, colour, icon }),
  deleteCollection: (id) => invoke('delete_collection', { id }),
  restoreCollection: (id) => invoke('restore_collection', { id }),
  setInCollection: (id, gameId, on) => invoke('set_in_collection', { id, gameId, on }),
  install: (gameId) => invoke('install', { gameId }),
  uninstall: (gameId, store) => invoke('uninstall', { gameId, store }),
  getDownloads: () => invoke('get_downloads'),
  getFinishedDownloads: () => invoke('get_finished_downloads'),
  getWaitingUpdates: () => invoke('get_waiting_updates'),
  comeForward: () => invoke('come_forward'),
  openDownloads: (store) => invoke('open_downloads', { store }),
  buy: (gameId, store) => invoke('buy', { gameId, store }),
  buyInBrowser: (gameId, store) => invoke('buy_in_browser', { gameId, store }),
  storeClosed: (store) => invoke('store_closed', { store }),
  signOutOfStores: () => invoke('sign_out_of_stores'),
  getNews: () => invoke('get_news'),
  loadNews: (force) => invoke('load_news', { force }),
  openSale: (store) => invoke('open_sale', { store }),
  openSaleGame: (store, gameId) => invoke('open_sale_game', { store, gameId }),
  getGameNews: () => invoke('get_game_news'),
  loadGameNews: (force) => invoke('load_game_news', { force }),
  openGamePost: (postId) => invoke('open_game_post', { postId }),
  getGamePost: (postId) => invoke('get_game_post', { postId }),
  openPostLink: (postId, link) => invoke('open_post_link', { postId, link }),
  getGuides: (gameId, words) => invoke('get_guides', { gameId, words }),
  readGuide: (guideId) => invoke('read_guide', { guideId }),
  openGuide: (guideId) => invoke('open_guide', { guideId }),
  openGuideLink: (guideId, link) => invoke('open_guide_link', { guideId, link }),
  openCommunity: (gameId, part) => invoke('open_community', { gameId, part }),
  getSettings: () => invoke('get_settings'),
  saveTheme: (choice) => invoke('save_theme', { choice }),
  setSeasonal: (on) => invoke('set_seasonal', { on }),
  setGameColours: (on) => invoke('set_game_colours', { on }),
  repaint: () => invoke('repaint'),
  saveLayout: (layout) => invoke('save_layout', { layout }),
  showcaseSeen: () => invoke('showcase_seen'),
  setShowAccounts: (on) => invoke('set_show_accounts', { on }),
  setStayInTray: (on) => invoke('set_stay_in_tray', { on }),
  setZoom: (percent) => invoke('set_zoom', { percent }),
  setOnline: (online) => invoke('set_online', { online }),
  connectStore: (store, key, account) => invoke('connect_store', { store, key, account }),
  disconnectStore: (store, account) => invoke('disconnect_store', { store, account }),
  showInstalled: (store) => invoke('show_installed', { store }),
  openKeyPage: (store) => invoke('open_key_page', { store }),
  refreshAccounts: (force) => invoke('refresh_accounts', { force }),
  getRecaps: () => invoke('get_recaps'),
  getRecap: (id) => invoke('get_recap', { id }),
  recapShown: (id) => invoke('recap_shown', { id }),
  getWeek: () => invoke('get_week'),
  getPlayYear: () => invoke('get_play_year'),
  getPlayDays: (gameId) => invoke('get_play_days', { gameId }),
  getBadges: () => invoke('get_badges'),
  getStardust: () => invoke('get_stardust'),
  unlockItem: (id) => invoke('unlock_item', { id }),
  undoUnlock: () => invoke('undo_unlock'),
  useItem: (id, on) => invoke('use_item', { id, on }),
  getDrives: () => invoke('get_drives'),
  getProfile: () => invoke('get_profile'),
  getProfileAchievements: () => invoke('get_profile_achievements'),
  getAchievementProgress: () => invoke('get_achievement_progress'),
  getRoom: () => invoke('get_room'),
  showInRoom: (chosen) => invoke('show_in_room', { chosen }),
  renameProfile: (name) => invoke('rename_profile', { name }),
  setStatus: (status) => invoke('set_status', { status }),
  choosePicture: (picture) => invoke('choose_picture', { picture }),
  addPicture: (picture) => invoke('add_picture', { picture }),
};

export const rustUpdates: UpdateBridge = {
  getUpdate: () => invoke('get_update'),
  checkForUpdate: (force) => invoke('check_for_update', { force }),
  startUpdate: () => invoke('start_update'),
  leaveUpdate: () => invoke('leave_update'),
  setUpdateOnOpening: (on) => invoke('set_update_on_opening', { on }),
};

export const rustPopups: PopupBridge = {
  setPopups: (choice) => invoke('set_popups', { choice }),
  chooseSound: (sound) => invoke('choose_sound', { sound }),
  addSound: (name, samples) => invoke('add_sound', { name, samples }),
  setSoundVolume: (volume) => invoke('set_sound_volume', { volume }),
  testPopup: () => invoke('test_popup'),
  nextPopup: () => invoke('next_popup'),
};

export const rustOverlay: OverlayBridge = {
  setOverlay: (choice) => invoke('set_overlay', { choice }),
  tryOverlay: () => invoke('try_overlay'),
  getOverlay: () => invoke('get_overlay'),
  showOverlay: () => invoke('show_overlay'),
  closeOverlay: (toAether) => invoke('close_overlay', { toAether }),
  getSong: (player) => invoke('get_song', { player }),
  pressSongButton: (player, button) => invoke('press_song_button', { player, button }),
};

export const bridge = window.aether ?? rustBridge;

/** Only the Rust version can update itself. */
export const updates = window.aether ? undefined : rustUpdates;

/** Only the Rust version notices achievements as they unlock. */
export const popups = window.aether ? undefined : rustPopups;

/** Only the Rust version can open over a game. */
export const overlay = window.aether ? undefined : rustOverlay;

/** On Electron the page draws the title bar. Otherwise Windows does. */
export const DRAWS_TITLE_BAR = window.aether !== undefined;
