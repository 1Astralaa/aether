import type { StoreId } from '../../shared/home.js';

/** One game for sale at one store, in pounds. */
export interface Offer {
  /** The store's id for the game. */
  storeId: string;
  name: string;
  pence: number;
  /** The game's own page on the store's site. */
  page: string;
  /** Where the store keeps its picture, or null. */
  picture: string | null;
}

export interface Page {
  offers: Offer[];
  /** Whether the store has another page after this one. */
  more: boolean;
}

/** Asks for one address through the network gate, and gives back what it says. */
export type Ask = (address: string) => Promise<unknown>;

/** Every store's games for sale come through this, so one failing never breaks the others. */
export interface StoreFeed {
  readonly id: StoreId;
  /** The sites its game pages may be on. */
  readonly pageHosts: readonly string[];
  /** The sites its pictures may come from, including anything under them. */
  readonly pictureHosts: readonly string[];
  /** One page of the store's games, most popular first. The first page is 0. */
  browse: (ask: Ask, page: number) => Promise<Page>;
  /** Games matching a name, or null if the store can't be searched. */
  search: ((ask: Ask, words: string) => Promise<Offer[]>) | null;
}

// Everything a store sends is untrusted, so nothing below assumes a value is there or is the right kind.

export function field(value: unknown, ...path: (string | number)[]): unknown {
  return path.reduce<unknown>((at, key) => (typeof at === 'object' && at !== null && Object.hasOwn(at, key) ? (at as Record<string | number, unknown>)[key] : undefined), value);
}

export function list(value: unknown, ...path: (string | number)[]): unknown[] {
  const found = field(value, ...path);
  return Array.isArray(found) ? found : [];
}

export function text(value: unknown, ...path: (string | number)[]): string | null {
  const found = field(value, ...path);
  return typeof found === 'string' && found.trim() ? found.trim() : null;
}

/** A whole number of pence, or null for anything that isn't a sensible price in pounds. */
export function pence(amount: unknown, currency: unknown, unit: 'pounds' | 'pence'): number | null {
  if (currency !== 'GBP' || (typeof amount !== 'number' && typeof amount !== 'string') || amount === '') return null;
  const value = Math.round(Number(amount) * (unit === 'pounds' ? 100 : 1));
  return Number.isSafeInteger(value) && value >= 0 && value < 100_000 ? value : null;
}

/** Keeps the first of any game listed twice. */
export function once(offers: (Offer | null)[]): Offer[] {
  const found = new Map<string, Offer>();
  for (const offer of offers) if (offer && !found.has(offer.storeId)) found.set(offer.storeId, offer);
  return [...found.values()];
}

/** A secure address on one of these sites, or null. */
export function addressOn(address: string | null, hosts: readonly string[], under = false): string | null {
  if (!address) return null;
  let url: URL;
  try {
    url = new URL(address.startsWith('//') ? `https:${address}` : address);
  } catch {
    return null;
  }
  const allowed = hosts.some((host) => url.hostname === host || (under && url.hostname.endsWith(`.${host}`)));
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && allowed ? url.href : null;
}
