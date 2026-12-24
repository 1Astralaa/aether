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

/** What a store says about one game. Pictures are addresses on the store's sites. */
export interface About {
  description: string | null;
  developers: string[];
  publishers: string[];
  released: string | null;
  reviews: { percent: number; count: number } | null;
  hero: string | null;
  screenshots: string[];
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
  /** More about one game, by the store's own id. */
  about: (ask: Ask, storeId: string) => Promise<About>;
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

/** Every one of these that is really some text. */
export const names = (values: unknown[]): string[] => values.filter((value): value is string => typeof value === 'string' && value.trim() !== '').map((value) => value.trim());

const LONGEST = 40_000;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', trade: '™', reg: '®', copy: '©' };

/** A store's description as plain text: no pictures, links or styling, with a blank line between paragraphs. */
export function plain(description: string | null): string | null {
  if (!description) return null;
  const words = description
    .slice(0, LONGEST)
    .replace(/\r/g, '')
    .replace(/<(script|style)\b[^<]*<\/\1>/gi, '')
    .replace(/<br\b[^<>]*>/gi, '\n')
    .replace(/<li\b[^<>]*>|\[\*\]/gi, '\n• ')
    .replace(/<\/?(?:p|div|ul|ol|h\d|hr)\b[^<>]*>|\[\/?(?:p|h\d|list|olist|hr|table|tr)\b[^[\]]*\]/gi, '\n\n')
    .replace(/<[^<>]*>|\[\/?(?:b|i|u|s|strike|img|url|video|previewyoutube|quote|code|spoiler|noparse|td|th|c|dynamiclink|carousel|expand)\b[^[\]]*\]|\[\/\*\]/gi, '')
    .replace(/&(?:#(\d{1,6})|([a-z]{2,6}));/gi, (whole, code: string | undefined, name: string | undefined) => (code ? String.fromCodePoint(Number(code)) : (ENTITIES[name!.toLowerCase()] ?? whole)))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}(?=• )/g, '\n')
    .replace(/•\s+(?=\S)/g, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return words || null;
}

/** A date games could really have come out on, or null. */
export function released(date: unknown): string | null {
  const time = typeof date === 'number' ? date * 1000 : typeof date === 'string' ? Date.parse(date) : NaN;
  // Stores use dates far in the future or past to mean there isn't one.
  return time > Date.UTC(1975, 0) && time < Date.UTC(2050, 0) ? new Date(time).toISOString() : null;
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
