import type { StoreId } from '../../shared/home.js';
import type { Ask, Offer } from '../shop/feed.js';

/** A game with a lower price than usual. */
export interface Reduced extends Offer {
  /** The usual price in pence, always more than `pence`. */
  was: number;
  /** ISO date and time, or null if the store doesn't say. */
  ends: string | null;
}

/** What a store says about its sale. Nothing here is guessed: anything the store leaves out is null. */
export interface Sale {
  /** Such as "Steam Winter Sale". */
  name: string | null;
  /** The store's own picture for the sale. */
  banner: string | null;
  /** How many games have a lower price. */
  count: number | null;
  /** Some of those games, most popular first. */
  games: Reduced[];
}

/** Asks through the network gate for a page instead of data. */
export type AskPage = (address: string) => Promise<string>;

/** Every store's sale comes through this, so one failing never breaks the others. */
export interface SaleFeed {
  readonly id: StoreId;
  /** The store's own page of games on sale. */
  readonly page: string;
  readonly pageHosts: readonly string[];
  /** The sites its pictures may come from, including anything under them. */
  readonly pictureHosts: readonly string[];
  /** Throws if the answer isn't one Aether can read. */
  get: (ask: Ask, askPage: AskPage) => Promise<Sale>;
}

/** The most games kept for one store. */
export const MOST_GAMES = 10;
const YEAR = 366 * 24 * 60 * 60 * 1000;

/** Leaves out a game whose price isn't really lower. */
export function reduced(offer: Offer | null, was: number | null, ends: string | null): Reduced | null {
  return offer && was !== null && was > offer.pence ? { ...offer, was, ends } : null;
}

/** When a price stops, or null. Stores use dates far in the future to mean it doesn't. */
export function endDate(date: unknown): string | null {
  const time = typeof date === 'number' ? date * 1000 : typeof date === 'string' ? Date.parse(date) : NaN;
  return time > 0 && time < Date.now() + YEAR ? new Date(time).toISOString() : null;
}

/** The first of these games, each one once. */
export function firstFew(games: (Reduced | null)[]): Reduced[] {
  const found = new Map<string, Reduced>();
  for (const game of games) if (game && !found.has(game.storeId)) found.set(game.storeId, game);
  return [...found.values()].slice(0, MOST_GAMES);
}

/** A number of games, or null if it isn't one. */
export function wholeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
