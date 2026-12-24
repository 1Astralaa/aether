import type { DownloadStatus, GameKind, StoreId } from '../../shared/home.js';

/** A game a store's own records say is installed on this PC. */
export interface FoundGame {
  /** The store's id for the game. */
  storeId: string;
  name: string;
  kind: GameKind;
  sizeBytes: number | null;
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

/** Every store works through this, so one failing never breaks the others. */
export interface StoreAdapter {
  readonly id: StoreId;
  /** Reads the store's files. Never changes them and never goes online. */
  scan(): Promise<StoreScan>;
  /** The address that asks Windows to start a game. The id must come from a scan. */
  launchAddress(storeId: string): string;
  /** What the store is downloading, for stores that keep a record Aether can read. Same rules as `scan`. */
  downloads?(): Promise<FoundDownload[]>;
  /** The address that opens the store app's own downloads page. */
  readonly downloadsAddress?: string;
}
