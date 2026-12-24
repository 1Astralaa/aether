import type { ThemeChoice } from './themes.js';

export type StoreId = 'steam' | 'epic' | 'gog' | 'xbox';

export const STORE_NAMES: Record<StoreId, string> = {
  steam: 'Steam',
  epic: 'Epic',
  gog: 'GOG',
  xbox: 'Xbox',
};

export type GameKind = 'game' | 'app';

export interface LibraryGame {
  id: string;
  name: string;
  kind: GameKind;
  /** A picture already on this PC, or null for a plain cover. */
  cover: string | null;
  /** A wide picture for the game's own page, or null to use the cover. */
  hero: string | null;
  stores: StoreId[];
  installed: boolean;
  /** The stores whose copy is on this PC. */
  installedFrom: StoreId[];
  /** Null when it isn't known. */
  sizeBytes: number | null;
  /** All the time the store has recorded, or null if it has no record. */
  minutesPlayed: number | null;
  /** The part of it in the last 14 days. Stores don't say which days. */
  minutesTwoWeeks: number | null;
  /** The last 7 days, which only Aether's own timing can give. Null until it has some. */
  minutesThisWeek: number | null;
  /** ISO date and time, or null if there is no record of it being played. */
  lastPlayed: string | null;
}

export interface Achievement {
  /** The store's id for it. */
  id: string;
  name: string;
  description: string;
  /** True if the game's makers want its details kept secret until it's unlocked. */
  hidden: boolean;
  unlocked: boolean;
  /** ISO date and time, or null if it's locked or the store didn't note when. */
  unlockedAt: string | null;
  /** How far along a locked one is, if the store counts it. */
  progress: { done: number; total: number } | null;
  /** The share of players who have it, from 0 to 100, or null if the store hasn't saved that. */
  rarity: number | null;
  /** A picture already on this PC, or null for a plain one. */
  picture: string | null;
}

/** What a game's own page shows on top of `LibraryGame`. All of it was already on this PC. */
export interface GameDetails {
  about: string | null;
  developers: string[];
  /** Empty if the game has none. Null if they aren't known. */
  achievements: Achievement[] | null;
  /** Why the achievements can't be shown, in plain words, or null if nothing went wrong. */
  problem: string | null;
}

export interface StorePrice {
  store: StoreId;
  pence: number;
}

export interface StoreGame {
  id: string;
  name: string;
  cover: string | null;
  /** The stores the owner already has it from. */
  ownedOn: StoreId[];
  prices: StorePrice[];
}

/** What a store says about a game it sells. The words are the store's own, as plain text. */
export interface StorePage {
  /** The store this came from, or null if none of them gave anything. */
  from: StoreId | null;
  description: string | null;
  developers: string[];
  publishers: string[];
  /** ISO date and time, or null if it isn't known. */
  released: string | null;
  /** What the store's own customers think, or null if it doesn't say. */
  reviews: { percent: number; count: number } | null;
  /** A wide picture, or null to use the cover. */
  hero: string | null;
  screenshots: string[];
  /** Why there is no description, in plain words, or null if there is one. */
  problem: string | null;
}

/** What a look round this PC found. */
export interface LibraryScan {
  games: LibraryGame[];
  /** The stores Aether knows how to look for. */
  storesChecked: StoreId[];
  /** The stores that are on this PC. */
  storesFound: StoreId[];
  /** Anything that had to be skipped, in plain words. */
  problems: string[];
  /** Stores the owner disconnected, whose games are left out until they ask for them back. */
  storesHidden: StoreId[];
  scannedAt: string;
}

/** Games for sale, from the last time the stores were checked. */
export interface StoreData {
  /** When the oldest price here was checked. */
  checkedAt: string;
  games: StoreGame[];
  /** The stores with more games to load. */
  more: StoreId[];
}

export interface HomeData {
  library: LibraryGame[];
  /** Null until the owner has checked prices. */
  store: StoreData | null;
}

/** One connection Aether made. */
export interface ActivityEntry {
  id: number;
  /** ISO date and time. */
  at: string;
  /** Such as "Checked prices". */
  reason: string;
  address: string;
  failed: boolean;
}

export interface AetherSettings {
  theme: ThemeChoice;
  /** One of ZOOM_LEVELS. */
  zoom: number;
  /** True unless the owner has chosen Offline. */
  online: boolean;
  /** Newest first. */
  activity: ActivityEntry[];
  /** Every store, in the usual order. */
  accounts: StoreAccount[];
}

/** Whether Aether is connected to a store. "hidden" means the owner disconnected it, so its games are out of view. */
export interface StoreAccount {
  store: StoreId;
  state: 'unavailable' | 'ready' | 'connected' | 'hidden';
  /** When its list of owned games was last checked, or null if it isn't connected. */
  checkedAt: string | null;
  /** Why the last check didn't work, in plain words, or null. */
  problem: string | null;
}

/** What a store is doing with a download right now. "stopped" means it isn't moving and the store hasn't said why. */
export type DownloadStatus = 'downloading' | 'preparing' | 'installing' | 'paused' | 'waiting' | 'stopped';

/** A game a store's own app is downloading or updating. Aether only watches. */
export interface GameDownload {
  id: string;
  name: string;
  cover: string | null;
  store: StoreId;
  status: DownloadStatus;
  /** True for a new version of a game that is already installed. */
  update: boolean;
  /** Null when the store hasn't said yet. */
  totalBytes: number | null;
  doneBytes: number | null;
  /** True when the amount done is worked out by Aether, not given by the store. */
  estimated: boolean;
  /** The speed the store last wrote down, and when. Null if there isn't a recent one. */
  speed: { mbps: number; at: string } | null;
}

/** What happened after asking for something, in words to show the owner. */
export interface ActionResult {
  ok: boolean;
  message: string;
}

/** What happened after asking the stores, and everything now known. The message is empty when it worked. */
export interface StoreCheck extends ActionResult {
  store: StoreData | null;
}

/** What happened after checking connected stores. */
export interface AccountCheck extends ActionResult {
  /** True if any store gave its list again. */
  checked: boolean;
}

/** Everything the interface can ask the main process to do. */
export interface AetherBridge {
  /** The last scan. Aether scans once by itself when it opens. */
  getLibrary(): Promise<LibraryScan>;
  scan(): Promise<LibraryScan>;
  /** More about one game, from what its store has saved on this PC. Never connects. */
  getDetails(gameId: string): Promise<GameDetails>;
  /** What was found last time. Never connects. */
  getStore(): Promise<StoreData | null>;
  /** Loads the start of each store's list, unless it was loaded in the last few hours. `force` loads it anyway. */
  loadStore(force: boolean): Promise<StoreCheck>;
  /** Loads the next games from these stores, or from every store if there are none. */
  moreFromStore(stores: StoreId[]): Promise<StoreCheck>;
  /** Asks the stores for games with this name. */
  searchStores(words: string): Promise<StoreCheck>;
  /** What a store says about one game it sells. Uses the saved copy if there is a recent one. */
  getStorePage(gameId: string): Promise<StorePage>;
  /** Asks the stores that aren't known to sell this game whether they do. */
  findElsewhere(gameId: string): Promise<StoreCheck>;
  /** Starts the copy from `store`, or the first installed one if that is null. */
  play(gameId: string, store: StoreId | null): Promise<ActionResult>;
  /** Asks the store's own app to install a game the owner has. */
  install(gameId: string): Promise<ActionResult>;
  /** Games that stores on this PC are downloading now, the active one first. Never connects. */
  getDownloads(): Promise<GameDownload[]>;
  /** Opens the store app's own downloads page, where a download can be paused or cancelled. */
  openDownloads(store: StoreId): Promise<ActionResult>;
  /** Opens the store's own page for a game in the owner's browser. It never pays for anything. */
  buy(gameId: string, store: StoreId): Promise<ActionResult>;
  getSettings(): Promise<AetherSettings>;
  /** The message is empty when it worked. */
  saveTheme(choice: ThemeChoice): Promise<ActionResult>;
  /** Makes everything in the window bigger or smaller. The message is empty when it worked. */
  setZoom(percent: number): Promise<ActionResult>;
  /** Allows or blocks every connection Aether makes. */
  setOnline(online: boolean): Promise<ActionResult>;
  /** Checks the owner's key with the store, then saves it encrypted if it works. */
  connectStore(store: StoreId, key: string): Promise<ActionResult>;
  /** Deletes the saved key and hides the store's games. Uninstalls nothing. */
  disconnectStore(store: StoreId): Promise<ActionResult>;
  /** Shows a disconnected store's installed games again, without connecting. */
  showInstalled(store: StoreId): Promise<ActionResult>;
  /** Opens the store's page for making a key in the owner's browser. */
  openKeyPage(store: StoreId): Promise<ActionResult>;
  /** Gets connected stores' lists of owned games, if they are more than a few hours old. `force` gets them anyway. */
  refreshAccounts(force: boolean): Promise<AccountCheck>;
}
