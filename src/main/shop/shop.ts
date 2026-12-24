import type { DatabaseSync } from 'node:sqlite';
import { STORE_NAMES, type ActionResult, type LibraryGame, type StoreCheck, type StoreData, type StoreGame, type StoreId, type StorePage } from '../../shared/home.js';
import { ART_SCHEME } from '../library.js';
import type { NetworkGate } from '../net/gate.js';
import { addressOn, type About, type Ask, type Offer, type StoreFeed } from './feed.js';
import type { Pictures } from './pictures.js';

const WAIT = 15_000;
const PICTURES_AT_ONCE = 6;
/** How long a store's list is used before asking for it again. */
export const KEEP_FOR = 6 * 60 * 60 * 1000;
export const LONGEST_SEARCH = 100;
/** How long a description is used before asking for it again. They rarely change. */
export const KEEP_ABOUT_FOR = 7 * 24 * 60 * 60 * 1000;
/** The stores to ask for a description, the ones that say the most first. */
const DESCRIBED_BEST_BY: StoreId[] = ['steam', 'gog', 'xbox', 'epic'];
const SCREENSHOTS = 6;

interface SavedOffer extends Offer {
  store: StoreId;
  checkedAt: string;
}

/**
 * Two copies are the same game only when their names match, apart from capitals, accents, trademark signs and punctuation.
 * "Standard Edition", "(PC)" and "(Windows)" are left off, because only some stores write them. Other editions are different things to buy.
 */
export function sameName(name: string): string {
  return name
    .replace(/[™®©]/g, '')
    .replace(/\s*\((PC|Windows)\)\s*$/i, '')
    .replace(/(\S)[\s:–—-]+Standard Edition\s*$/i, '$1')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}+]+/gu, ' ')
    .trim();
}

/** Games for sale, from the stores' own sites. */
export class Shop {
  /** One thing at a time, so the stores never get a burst of requests. */
  private queue: Promise<unknown> = Promise.resolve();
  /** Searches already made since Aether opened. */
  private readonly searched = new Set<string>();
  /** Every picture that may be shown, by the name it is saved under. */
  private readonly known = new Map<string, string>();
  private readonly downloads = new Map<string, Promise<void>>();
  private downloading = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly db: DatabaseSync | null,
    private readonly gate: NetworkGate,
    private readonly feeds: StoreFeed[],
    private readonly pictures: Pictures,
    private readonly library: () => Promise<LibraryGame[]>,
    private readonly openAddress: (address: string) => Promise<void>,
    private readonly now: () => number = Date.now,
  ) {}

  /** What was found the last time the stores were asked. Never connects. */
  async get(): Promise<StoreData | null> {
    const offers = this.offers();
    if (!offers.length) return null;
    const mine = new Map<string, Set<StoreId>>();
    for (const game of await this.library()) {
      const key = sameName(game.name);
      mine.set(key, new Set([...(mine.get(key) ?? []), ...game.stores]));
    }
    const progress = this.progress();
    return {
      // The oldest, so no price looks newer than it is.
      checkedAt: offers.reduce((oldest, { checkedAt }) => (checkedAt < oldest ? checkedAt : oldest), offers[0]!.checkedAt),
      more: this.feeds.map(({ id }) => id).filter((id) => progress.get(id)?.more),
      games: [...group(offers)].map(([id, copies]): StoreGame => {
        const picture = copies.find((copy) => copy.picture)?.picture;
        return {
          id,
          name: copies[0]!.name,
          cover: picture ? `${ART_SCHEME}://shop/${this.remember(picture)}` : null,
          ownedOn: [...(mine.get(sameName(copies[0]!.name)) ?? [])],
          prices: copies.map(({ store, pence }) => ({ store, pence })),
        };
      }),
    };
  }

  /** Loads the start of each store's list, leaving alone any store asked in the last few hours unless `force` is true. */
  load(force: boolean): Promise<StoreCheck> {
    return this.inTurn(async () => {
      const progress = this.progress();
      const due = this.feeds.filter(({ id }) => {
        const age = this.now() - Date.parse(progress.get(id)?.checkedAt ?? '');
        // A date in the future means the clock has changed, so it can't be trusted.
        return force || !(age >= 0 && age < KEEP_FOR);
      });
      if (due.length && this.gate.online) this.searched.clear();
      const problems = await this.round(due, 0);
      if (due.length) await this.pictures.keepOnly([...this.offers().flatMap(({ picture }) => picture ?? []), ...this.savedAbouts().flatMap(({ hero, screenshots }) => [hero ?? [], screenshots].flat())]).catch(() => {});
      return problems;
    });
  }

  /** Loads the next page from each of these stores that has one, or from any store if none are named. */
  more(stores: StoreId[]): Promise<StoreCheck> {
    return this.inTurn(() => {
      const progress = this.progress();
      const next = this.feeds.filter(({ id }) => progress.get(id)?.more && (!stores.length || stores.includes(id)));
      return this.round(next, null);
    });
  }

  /** Adds games with this name. The same search isn't sent twice. */
  search(words: string): Promise<StoreCheck> {
    const term = words.trim().slice(0, LONGEST_SEARCH);
    const key = sameName(term);
    return this.inTurn(async () => {
      if (!key || this.searched.has(key)) return [];
      const wanted = key.split(' ').filter((word) => word !== 'and');
      const problems = await this.askAll(
        this.feeds.filter(({ search }) => search),
        'Searched for a game',
        // Some stores fill a search with games that have nothing to do with it.
        async (feed, ask) => (await feed.search!(ask, term)).filter((offer) => wanted.every((word) => sameName(offer.name).includes(word))),
        (results) => this.save(results),
      );
      if (!problems.length) this.searched.add(key);
      return problems;
    });
  }

  /** Asks each store that isn't known to sell this game, so its page can compare every price. Asked once, like a search. */
  elsewhere(gameId: string): Promise<StoreCheck> {
    return this.inTurn(async () => {
      const copies = group(this.offers()).get(gameId);
      if (!copies || this.searched.has(`=${gameId}`)) return [];
      const name = copies[0]!.name.replace(/[™®©]/g, '').slice(0, LONGEST_SEARCH);
      const problems = await this.askAll(
        this.feeds.filter(({ id, search }) => search && !copies.some(({ store }) => store === id)),
        'Compared prices for a game',
        async (feed, ask) => (await feed.search!(ask, name)).filter((offer) => sameName(offer.name) === sameName(name)),
        (results) => this.save(results),
      );
      if (!problems.length) this.searched.add(`=${gameId}`);
      return problems;
    });
  }

  /** What a store says about a game. Asks one store at a time, and stops at the first with a description. */
  async page(gameId: string): Promise<StorePage> {
    const copies = group(this.offers()).get(gameId) ?? [];
    const inOrder = copies.toSorted((a, b) => DESCRIBED_BEST_BY.indexOf(a.store) - DESCRIBED_BEST_BY.indexOf(b.store));
    const silent: StoreId[] = [];
    const failed: StoreId[] = [];
    let spare: { from: StoreId; about: About } | null = null;
    for (const { store, storeId } of inOrder) {
      const about = await this.about(store, storeId);
      if (about?.description) return this.show(store, about, null);
      (about ? silent : failed).push(store);
      if (about) spare ??= { from: store, about };
    }
    const named = (stores: StoreId[]) => new Intl.ListFormat('en-GB').format(stores.map((id) => STORE_NAMES[id]));
    const problem = !copies.length
      ? 'Aether can’t find this game any more. Close this, then refresh the Store.'
      : !failed.length
        ? `${named(silent)} ${silent.length === 1 ? 'doesn’t' : 'don’t'} give a description of this game.`
        : this.gate.online
          ? `${named(failed)} couldn’t be reached, so there’s no description to show. Close this, then open the game again.`
          : 'Aether is Offline and hasn’t saved a description of this game. Close this, then switch it to Online at the top to see one.';
    return this.show(spare?.from ?? null, spare?.about ?? null, problem);
  }

  private show(from: StoreId | null, about: About | null, problem: string | null): StorePage {
    const art = (address: string) => `${ART_SCHEME}://shop/${this.remember(address)}`;
    return {
      from,
      description: about?.description ?? null,
      developers: about?.developers ?? [],
      publishers: about?.publishers ?? [],
      released: about?.released ?? null,
      reviews: about?.reviews ?? null,
      hero: about?.hero ? art(about.hero) : null,
      screenshots: about?.screenshots.map(art) ?? [],
      problem,
    };
  }

  /** From the saved copy if it's recent, or if the store can't be asked. Null if there is nothing. */
  private async about(store: StoreId, storeId: string): Promise<About | null> {
    const feed = this.feeds.find(({ id }) => id === store);
    const saved = this.savedAbouts(store, storeId)[0];
    const age = this.now() - Date.parse(saved?.checkedAt ?? '');
    if (!feed || !this.gate.online || (age >= 0 && age < KEEP_ABOUT_FOR)) return saved ?? null;
    try {
      const found = await feed.about(this.askFor(feed, 'Loaded a game’s description'), storeId);
      const onStore = (address: string | null) => addressOn(address, feed.pictureHosts, true);
      const about: About = { ...found, hero: onStore(found.hero), screenshots: found.screenshots.flatMap((address) => onStore(address) ?? []).slice(0, SCREENSHOTS) };
      this.db
        ?.prepare('INSERT OR REPLACE INTO about (store, store_id, value, checked_at) VALUES (?, ?, ?, ?)')
        .run(store, storeId, JSON.stringify(about), new Date(this.now()).toISOString());
      return about;
    } catch {
      return saved ?? null;
    }
  }

  /** Saved descriptions: one game's, or all of them. */
  private savedAbouts(store?: StoreId, storeId?: string): (About & { checkedAt: string })[] {
    try {
      const rows = store
        ? this.db?.prepare('SELECT value, checked_at FROM about WHERE store = ? AND store_id = ?').all(store, storeId ?? '')
        : this.db?.prepare('SELECT value, checked_at FROM about').all();
      return (rows ?? []).map((row) => ({ ...(JSON.parse(String(row.value)) as About), checkedAt: String(row.checked_at) }));
    } catch {
      return [];
    }
  }

  private askFor(feed: StoreFeed, reason: string): Ask {
    return async (address) => {
      const response = await this.gate.request(address, reason, { signal: AbortSignal.timeout(WAIT) });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`${STORE_NAMES[feed.id]} answered ${response.status}.`);
      }
      return response.json();
    };
  }

  private inTurn(work: () => Promise<string[]>): Promise<StoreCheck> {
    const result = this.queue.then(async (): Promise<StoreCheck> => {
      if (!this.gate.online) return { ok: false, message: '', store: await this.get() };
      const problems = await work();
      // Going Offline partway isn't a problem with the stores.
      const message = this.gate.online ? problems.join(' ') : '';
      return { ok: !problems.length, message, store: await this.get() };
    });
    this.queue = result.catch(() => {});
    return result;
  }

  /** One page from each store. `page` is null to carry on from the last one. */
  private round(feeds: StoreFeed[], page: number | null): Promise<string[]> {
    const progress = this.progress();
    const pages = new Map<StoreId, { next: number; more: boolean }>();
    return this.askAll(
      feeds,
      page === 0 ? 'Checked prices' : 'Loaded more games',
      async (feed, ask) => {
        const number = page ?? progress.get(feed.id)!.next;
        const { offers, more } = await feed.browse(ask, number);
        // A later page can be nothing but extras, but an empty first page means the store has changed something.
        if (!offers.length && number === 0) throw new Error('Nothing Aether could read.');
        pages.set(feed.id, { next: number + 1, more });
        return offers;
      },
      (results) => this.save(results, pages, page === 0),
    );
  }

  /** Asks several stores the same thing, then saves what they said. Gives back anything that went wrong, in plain words. */
  private async askAll(
    feeds: StoreFeed[],
    reason: string,
    get: (feed: StoreFeed, ask: Ask) => Promise<Offer[]>,
    save: (results: Map<StoreId, Offer[]>) => void,
  ): Promise<string[]> {
    const results = new Map<StoreId, Offer[]>();
    const failed: StoreId[] = [];
    await Promise.all(
      feeds.map(async (feed) => {
        try {
          const offers = await get(feed, this.askFor(feed, reason));
          results.set(feed.id, offers.map((offer) => ({ ...offer, picture: addressOn(offer.picture, feed.pictureHosts, true) })));
        } catch {
          failed.push(feed.id);
        }
      }),
    );
    if (results.size) save(results);
    if (!failed.length) return [];
    return [`${feeds.filter(({ id }) => failed.includes(id)).map(({ id }) => STORE_NAMES[id]).join(', ').replace(/, ([^,]*)$/, ' and $1')} couldn’t be reached, so some games or prices may be missing or out of date.`];
  }

  private save(results: Map<StoreId, Offer[]>, pages = new Map<StoreId, { next: number; more: boolean }>(), replace = false): void {
    const { db } = this;
    // The gate has already refused to connect without a database.
    if (!db) return;
    const at = new Date(this.now()).toISOString();
    db.exec('BEGIN');
    try {
      const clear = db.prepare('DELETE FROM price WHERE store = ?');
      if (replace) for (const store of results.keys()) clear.run(store);
      // An update keeps the game's place in the list, so nothing moves while the owner is looking at it.
      const add = db.prepare(
        `INSERT INTO price (store, store_id, name, pence, page, picture, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (store, store_id) DO UPDATE SET name = excluded.name, pence = excluded.pence, page = excluded.page, picture = excluded.picture, checked_at = excluded.checked_at`,
      );
      for (const { store, offer } of mix(results)) add.run(store, offer.storeId, offer.name, offer.pence, offer.page, offer.picture, at);
      // `checked_at` is when the list was started, so loading more doesn't make old prices look new.
      const place = db.prepare(
        `INSERT INTO store_progress (store, next_page, more, checked_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (store) DO UPDATE SET next_page = excluded.next_page, more = excluded.more${replace ? ', checked_at = excluded.checked_at' : ''}`,
      );
      for (const [store, { next, more }] of pages) place.run(store, next, more ? 1 : 0, at);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  private progress(): Map<StoreId, { next: number; more: boolean; checkedAt: string }> {
    try {
      const rows = this.db?.prepare('SELECT store, next_page, more, checked_at FROM store_progress').all() ?? [];
      return new Map(rows.map((row) => [row.store as StoreId, { next: Number(row.next_page), more: row.more === 1, checkedAt: String(row.checked_at) }]));
    } catch {
      return new Map();
    }
  }

  private offers(): SavedOffer[] {
    try {
      const rows = this.db?.prepare('SELECT store, store_id, name, pence, page, picture, checked_at FROM price ORDER BY rowid').all() ?? [];
      return rows.map((row) => ({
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

  private remember(address: string): string {
    const name = this.pictures.name(address);
    this.known.set(name, address);
    return name;
  }

  /** The file behind an address from `get`, downloaded the first time it is shown. Null for anything else. */
  async pictureFile(address: string): Promise<string | null> {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return null;
    }
    const picture = url.host === 'shop' ? this.known.get(url.pathname.slice(1)) : undefined;
    if (!picture) return null;
    if (!(await this.pictures.has(picture)) && this.gate.online) {
      let download = this.downloads.get(picture);
      if (!download) {
        download = this.download(picture).finally(() => this.downloads.delete(picture));
        this.downloads.set(picture, download);
      }
      await download;
    }
    return (await this.pictures.has(picture)) ? this.pictures.file(this.pictures.name(picture)) : null;
  }

  private async download(address: string): Promise<void> {
    if (this.downloading >= PICTURES_AT_ONCE) await new Promise<void>((ready) => this.waiting.push(ready));
    else this.downloading += 1;
    try {
      await this.pictures.save(address, await this.gate.request(address, 'Downloaded game pictures', { signal: AbortSignal.timeout(WAIT) }));
    } catch {
      // The game shows a plain cover instead.
    } finally {
      const next = this.waiting.shift();
      // The next one takes this one's place.
      if (next) next();
      else this.downloading -= 1;
    }
  }

  /** Opens the store's own page in the owner's browser. Only pages that came from that store's own list. */
  async buy(gameId: string, store: StoreId): Promise<ActionResult> {
    const offer = group(this.offers()).get(gameId)?.find((copy) => copy.store === store);
    const hosts = this.feeds.find(({ id }) => id === store)?.pageHosts ?? [];
    const page = offer && addressOn(offer.page, hosts);
    if (!page) return { ok: false, message: 'Aether can’t find that page any more. Refresh the Store, then try again.' };
    try {
      await this.openAddress(page);
      return { ok: true, message: `Opened ${offer.name} on ${STORE_NAMES[store]} in your browser.` };
    } catch {
      return { ok: false, message: `The page for ${offer.name} didn’t open. Try again.` };
    }
  }
}

/** Every store's games in one list, spread evenly, with each store's own order kept. */
function mix(results: Map<StoreId, Offer[]>): { store: StoreId; offer: Offer }[] {
  return [...results]
    .flatMap(([store, offers]) => offers.map((offer, i) => ({ store, offer, place: (i + 0.5) / offers.length })))
    .toSorted((a, b) => a.place - b.place);
}

/** Each game once, with every store that sells it. Two games with one name at the same store stay apart. */
function group(offers: SavedOffer[]): Map<string, SavedOffer[]> {
  const games = new Map<string, SavedOffer[]>();
  for (const offer of offers) {
    const own = `${offer.store}-${offer.storeId}`;
    const name = sameName(offer.name).replaceAll(' ', '-') || own;
    const copies = games.get(name);
    if (!copies) games.set(name, [offer]);
    else if (copies.some(({ store }) => store === offer.store)) games.set(own, [offer]);
    else copies.push(offer);
  }
  return games;
}
