import type { Achievement, DownloadStatus, GameKind, StoreId } from '../../shared/home.js';

/** A game a store's own records say is installed on this PC. */
export interface FoundGame {
  /** The store's id for the game. */
  storeId: string;
  name: string;
  kind: GameKind;
  sizeBytes: number | null;
  /** The store's own totals, or null if it has no record. */
  minutesPlayed: number | null;
  minutesTwoWeeks: number | null;
  /** ISO date and time, or null if the store has no record of it. */
  lastPlayed: string | null;
  /** Full paths of pictures already on this PC. */
  coverFile: string | null;
  heroFile: string | null;
}

export interface StoreScan {
  /** False when the store isn't on this PC. */
  found: boolean;
  games: FoundGame[];
  /** Anything that had to be skipped, in plain words. */
  problems: string[];
}

/** What a store has saved about one game, for its own page. */
export interface FoundDetails {
  about: string | null;
  developers: string[];
  /** Empty if the game has none. Null if the store hasn't saved them, or `problem` says why they can't be read. In these, `picture` is the store's own name for it, to give to `achievementPicture`. */
  achievements: Achievement[] | null;
  problem: string | null;
}

/** A download a store's own records describe. */
export interface FoundDownload {
  storeId: string;
  name: string;
  status: DownloadStatus;
  update: boolean;
  totalBytes: number | null;
  doneBytes: number | null;
  estimated: boolean;
  speed: { mbps: number; at: string } | null;
  coverFile: string | null;
}

/** A game a store says the owner has, whether or not it's installed. */
export interface OwnedGame {
  storeId: string;
  name: string;
  minutesPlayed: number | null;
  minutesTwoWeeks: number | null;
  /** ISO date and time, or null if the store has no record of it. */
  lastPlayed: string | null;
}

/** Something that stopped an account working, in words to show the owner. It must never include a key. */
export class AccountProblem extends Error {}

/** Asks one address through the network gate. */
export type AccountAsk = (address: string, headers: Record<string, string>) => Promise<Response>;

/** Reading what the owner has, for stores that officially allow it with the owner's own key. */
export interface AccountSource {
  /** Checks and tidies what the owner pasted. Throws an `AccountProblem` if it can't be a key. */
  readKey(pasted: string): string;
  /** Which account is used on this PC, from the store's files. Throws an `AccountProblem` if there isn't one. */
  findAccountId(): Promise<string>;
  ownedGames(ask: AccountAsk, key: string, accountId: string): Promise<OwnedGame[]>;
  /** The store's own page for making a key. */
  readonly keyPage: string;
}

/** A program to start, without a shell. */
export interface Program {
  file: string;
  options: string[];
  /** The folder to start it in, or null for no particular one. */
  folder: string | null;
}

/** Every store works through this, so one failing never breaks the others. */
export interface StoreAdapter {
  readonly id: StoreId;
  /** Reads the store's files. Never changes them and never goes online. */
  scan(): Promise<StoreScan>;
  /** The address that asks the store's app to start a game. The id must come from a scan. Every store has this or `program`. */
  launchAddress?(storeId: string): string;
  /** What starts a game without the store's app. The id must come from a scan. */
  program?(storeId: string): Program;
  /** More about one game, for stores that keep it on this PC. Same rules as `scan`. The id must come from a scan. */
  details?(storeId: string): Promise<FoundDetails>;
  /** Where the store keeps an achievement's picture. The file may not be there. */
  achievementPicture?(storeId: string, picture: string): string | null;
  /** What the store is downloading, for stores that keep a record Aether can read. Same rules as `scan`. */
  downloads?(): Promise<FoundDownload[]>;
  /** The address that opens the store app's own downloads page. */
  readonly downloadsAddress?: string;
  /** Only for stores Aether can connect to. */
  readonly account?: AccountSource;
  /** Adds what this PC already knows, such as pictures, to games that aren't installed. Leaves out anything that isn't a game or app. Never goes online. */
  describeOwned?(games: OwnedGame[]): Promise<FoundGame[]>;
  /** The address that asks the store's app to install a game. */
  installAddress?(storeId: string): string;
}
