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
  /** Null when it isn't known. */
  sizeBytes: number | null;
  /** Null until something has timed the game. */
  minutesPlayed: number | null;
  minutesThisWeek: number | null;
  /** ISO date and time, or null if there is no record of it being played. */
  lastPlayed: string | null;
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

/** What a look round this PC found. */
export interface LibraryScan {
  games: LibraryGame[];
  /** The stores Aether knows how to look for. */
  storesChecked: StoreId[];
  /** The stores that are on this PC. */
  storesFound: StoreId[];
  /** Anything that had to be skipped, in plain words. */
  problems: string[];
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
  /** The stores the owner has signed in to, or null until Aether can do that. */
  connected: StoreId[] | null;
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

/** Everything the interface can ask the main process to do. */
export interface AetherBridge {
  /** The last scan. Aether scans once by itself when it opens. */
  getLibrary(): Promise<LibraryScan>;
  scan(): Promise<LibraryScan>;
  /** What was found last time. Never connects. */
  getStore(): Promise<StoreData | null>;
  /** Loads the start of each store's list, unless it was loaded in the last few hours. `force` loads it anyway. */
  loadStore(force: boolean): Promise<StoreCheck>;
  /** Loads the next games from these stores, or from every store if there are none. */
  moreFromStore(stores: StoreId[]): Promise<StoreCheck>;
  /** Asks the stores for games with this name. */
  searchStores(words: string): Promise<StoreCheck>;
  play(gameId: string): Promise<ActionResult>;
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
  /** Signs in to a store on its own page, or forgets that sign-in. */
  setConnected(store: StoreId, connected: boolean): Promise<ActionResult>;
}
