import type { DatabaseSync } from 'node:sqlite';
import { STORE_NAMES, type ActionResult, type LibraryGame, type StoreCheck, type StoreData, type StoreGame, type StoreId } from '../../shared/home.js';
import { ART_SCHEME } from '../library.js';
import type { NetworkGate } from '../net/gate.js';
import { addressOn, type Ask, type Offer, type StoreFeed } from './feed.js';
import type { Pictures } from './pictures.js';

const WAIT = 15_000;
const PICTURES_AT_ONCE = 4;
export const LONGEST_SEARCH = 100;

interface SavedOffer extends Offer {
  store: StoreId;
  checkedAt: string;
}

/** Two copies are the same game only when their names match, apart from capitals, accents, trademark signs and punctuation. */
export function sameName(name: string): string {
  return name
    .replace(/[™®©]/g, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}+]+/gu, ' ')
    .trim();
}

/** Games for sale, from the stores' own sites. Nothing is fetched until the owner asks. */
export class Shop {
  /** Used by itself only if the database can't be opened. */
  private unsaved: SavedOffer[] = [];
  private checking = false;

  constructor(
    private readonly db: DatabaseSync | null,
    private readonly gate: NetworkGate,
    private readonly feeds: StoreFeed[],
    private readonly pictures: Pictures,
    private readonly library: () => Promise<LibraryGame[]>,
    private readonly openAddress: (address: string) => Promise<void>,
  ) {}

  /** What was found the last time the stores were checked. Never connects. */
  async get(): Promise<StoreData | null> {
    const offers = this.offers();
    if (!offers.length) return null;
    const mine = new Map<string, Set<StoreId>>();
    for (const game of await this.library()) {
      const key = sameName(game.name);
      mine.set(key, new Set([...(mine.get(key) ?? []), ...game.stores]));
    }
    return {
      // The oldest, so no price looks newer than it is.
      checkedAt: offers.reduce((oldest, { checkedAt }) => (checkedAt < oldest ? checkedAt : oldest), offers[0]!.checkedAt),
      games: await Promise.all(
        [...group(offers)].map(async ([id, copies]): Promise<StoreGame> => {
          let cover: string | null = null;
          for (const { picture } of copies) {
            if (!cover && picture && (await this.pictures.has(picture))) cover = `${ART_SCHEME}://shop/${this.pictures.name(picture)}`;
          }
          return {
            id,
            name: copies[0]!.name,
            cover,
            ownedOn: [...(mine.get(sameName(copies[0]!.name)) ?? [])],
            prices: copies.map(({ store, pence }) => ({ store, pence })),
          };
        }),
      ),
    };
  }

  /** Asks the stores for what they are showing now, or for games with this name. */
  async check(words: string): Promise<StoreCheck> {
    if (!this.gate.online) return { ok: false, message: 'Aether is Offline. Switch it to Online at the top, then try again.', store: await this.get() };
    if (this.checking) return { ok: false, message: 'Aether is already checking the stores.', store: await this.get() };
    this.checking = true;
    try {
      const term = words.trim().slice(0, LONGEST_SEARCH);
      const results = await Promise.all(this.feeds.map((feed) => this.checkOne(feed, term)));
      const problems = results.flatMap(({ problem }) => problem ?? []);
      const found = results.reduce((sum, { count }) => sum + count, 0);
      await this.pictures.keepOnly(this.offers().flatMap(({ picture }) => picture ?? [])).catch(() => {});
      const done = term
        ? found
          ? `Finished looking for “${term}”.`
          : `No prices found for “${term}”.`
        : found
          ? 'Prices checked.'
          : 'No prices found.';
      return { ok: !problems.length, message: this.gate.online ? [done, ...problems].join(' ') : 'Aether went Offline, so it stopped checking.', store: await this.get() };
    } finally {
      this.checking = false;
    }
  }

  private async checkOne(feed: StoreFeed, term: string): Promise<{ count: number; problem?: string }> {
    const name = STORE_NAMES[feed.id];
    const ask: Ask = async (address) => {
      const response = await this.gate.request(address, term ? 'Searched for a game' : 'Checked prices', { signal: AbortSignal.timeout(WAIT) });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`${name} answered ${response.status}.`);
      }
      return response.json();
    };
    let offers: Offer[];
    try {
      if (term ? !feed.search : !feed.featured) return { count: 0 };
      const listed = term ? await feed.search!(ask, term) : await feed.featured!(ask);
      const wanted = sameName(term).split(' ').filter((word) => word !== 'and');
      // Some stores fill a search with games that have nothing to do with it.
      offers = listed.filter((offer) => wanted.every((word) => sameName(offer.name).includes(word))).map((offer) => ({
        ...offer,
        picture: addressOn(offer.picture, feed.pictureHosts, true),
      }));
    } catch {
      return { count: 0, problem: `${name} couldn’t be checked, so any prices shown for it are from before. Try again later.` };
    }
    // An empty answer to a search is normal. An empty shop front means the store has changed something.
    if (!offers.length && !term) return { count: 0, problem: `${name} didn’t send any prices Aether could read.` };
    this.save(feed.id, offers, !term);
    await this.savePictures(offers);
    return { count: offers.length };
  }

  private save(store: StoreId, offers: Offer[], replace: boolean): void {
    const checkedAt = new Date().toISOString();
    const saved = offers.map((offer) => ({ ...offer, store, checkedAt }));
    const { db } = this;
    if (!db) {
      const ids = new Set(offers.map(({ storeId }) => storeId));
      this.unsaved = [...this.unsaved.filter((old) => old.store !== store || (!replace && !ids.has(old.storeId))), ...saved];
      return;
    }
    db.exec('BEGIN');
    try {
      if (replace) db.prepare('DELETE FROM price WHERE store = ?').run(store);
      const add = db.prepare('INSERT OR REPLACE INTO price (store, store_id, name, pence, page, picture, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const offer of offers) add.run(store, offer.storeId, offer.name, offer.pence, offer.page, offer.picture, checkedAt);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  private async savePictures(offers: Offer[]): Promise<void> {
    const waiting = offers.flatMap(({ picture }) => picture ?? []);
    const work = async () => {
      for (let address = waiting.shift(); address; address = waiting.shift()) {
        try {
          if (await this.pictures.has(address)) continue;
          await this.pictures.save(address, await this.gate.request(address, 'Downloaded game pictures', { signal: AbortSignal.timeout(WAIT) }));
        } catch {
          // The game shows a plain cover instead.
        }
      }
    };
    await Promise.all(Array.from({ length: PICTURES_AT_ONCE }, work));
  }

  private offers(): SavedOffer[] {
    if (!this.db) return this.unsaved;
    try {
      return this.db
        .prepare('SELECT store, store_id, name, pence, page, picture, checked_at FROM price ORDER BY rowid')
        .all()
        .map((row) => ({
          store: row.store as StoreId,
          storeId: String(row.store_id),
          name: String(row.name),
          pence: Number(row.pence),
          page: String(row.page),
          picture: row.picture === null ? null : String(row.picture),
          checkedAt: String(row.checked_at),
        }));
    } catch {
      return [];
    }
  }

  /** Opens the store's own page in the owner's browser. Only pages that came from that store's own list. */
  async buy(gameId: string, store: StoreId): Promise<ActionResult> {
    const offer = group(this.offers()).get(gameId)?.find((copy) => copy.store === store);
    const hosts = this.feeds.find(({ id }) => id === store)?.pageHosts ?? [];
    const page = offer && addressOn(offer.page, hosts);
    if (!page) return { ok: false, message: 'Aether can’t find that page any more. Check prices again.' };
    try {
      await this.openAddress(page);
      return { ok: true, message: `Opened ${offer.name} on ${STORE_NAMES[store]} in your browser.` };
    } catch {
      return { ok: false, message: `The page for ${offer.name} didn’t open. Try again.` };
    }
  }

  /** The saved picture behind an address from `get`, or null for anything else. */
  pictureFile(address: string): string | null {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return null;
    }
    return url.host === 'shop' ? this.pictures.file(url.pathname.slice(1)) : null;
  }
}

/** Each game once, with every store that sells it. Two games with one name at the same store stay apart. */
function group(offers: SavedOffer[]): Map<string, SavedOffer[]> {
  const games = new Map<string, SavedOffer[]>();
  const perStore = new Map<StoreId, SavedOffer[]>();
  for (const offer of offers) perStore.set(offer.store, [...(perStore.get(offer.store) ?? []), offer]);
  const longest = Math.max(0, ...[...perStore.values()].map((list) => list.length));
  // Taking turns, so the page doesn't show one store's games before all the others.
  const mixed = Array.from({ length: longest }, (_, i) => [...perStore.values()].flatMap((list) => list[i] ?? [])).flat();
  for (const offer of mixed) {
    const own = `${offer.store}-${offer.storeId}`;
    const name = sameName(offer.name).replaceAll(' ', '-') || own;
    const copies = games.get(name);
    if (!copies) games.set(name, [offer]);
    else if (copies.some(({ store }) => store === offer.store)) games.set(own, [offer]);
    else copies.push(offer);
  }
  return games;
}
