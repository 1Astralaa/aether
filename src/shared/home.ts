export type StoreId = 'steam' | 'epic' | 'gog' | 'xbox';

export const STORE_NAMES: Record<StoreId, string> = {
  steam: 'Steam',
  epic: 'Epic',
  gog: 'GOG',
  xbox: 'Xbox',
};

export interface LibraryGame {
  id: string;
  name: string;
  /** A picture already on this PC, or null for a plain cover. */
  cover: string | null;
  stores: StoreId[];
  installed: boolean;
  minutesPlayed: number;
  minutesThisWeek: number;
  /** ISO date and time, or null if it has never been played. */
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
  owned: boolean;
  prices: StorePrice[];
}

export interface HomeData {
  /** Null until Aether is able to look for games. */
  library: LibraryGame[] | null;
  /** Null until Aether is able to check prices. */
  store: { checkedAt: string; games: StoreGame[] } | null;
}

export type PlayResult = { ok: true } | { ok: false; message: string };

/** Everything the interface can ask the main process to do. */
export interface AetherBridge {
  getHome(): Promise<HomeData>;
  play(gameId: string): Promise<PlayResult>;
}
