import type { DatabaseSync } from 'node:sqlite';
import { STORE_NAMES, type ActionResult, type StoreId, type StoreNews } from '../../shared/home.js';
import type { NetworkGate } from '../net/gate.js';
import { addressOn } from '../shop/feed.js';
import type { Pictures } from '../shop/pictures.js';
import { ShownPictures } from '../shop/shown.js';
import type { Sale, SaleFeed } from './feed.js';

const WAIT = 20_000;
/** How long a store's answer is used before asking again. */
export const KEEP_NEWS_FOR = 6 * 60 * 60 * 1000;
/** An answer older than this says nothing about what is on now, so it isn't shown. */
export const TOO_OLD = 2 * 24 * 60 * 60 * 1000;

type SavedSale = Sale & { checkedAt: string };

/** The sales on at each store now, from the stores' own sites. */
export class News {
  private loading: Promise<StoreNews[]> | null = null;
  /** The stores that couldn't be reached the last time they were asked. */
  private readonly failed = new Set<StoreId>();
  private readonly shown: ShownPictures;

  constructor(
    private readonly db: DatabaseSync | null,
    private readonly gate: NetworkGate,
    private readonly feeds: SaleFeed[],
    private readonly pictures: Pictures,
    private readonly openAddress: (address: string) => Promise<void>,
    private readonly now: () => number = Date.now,
  ) {
    this.shown = new ShownPictures('news', gate, pictures);
  }

  /** What each store said last time, leaving out anything that has ended. Never connects. */
  get(): StoreNews[] {
    return this.feeds.map(({ id }): StoreNews => {
      const failed = this.failed.has(id);
      const sale = this.current(id);
      if (!sale) return { store: id, checkedAt: null, name: null, banner: null, count: null, games: [], failed };
      const games = sale.games.filter((game) => !this.ended(game.ends));
      // Once every price has ended, so has the sale.
      const over = this.over(sale);
      return {
        store: id,
        checkedAt: sale.checkedAt,
        name: over ? null : sale.name,
        banner: over || !sale.banner ? null : this.shown.show(sale.banner),
        count: over ? null : sale.count,
        games: games.map(({ storeId, name, picture, pence, was, ends }) => ({ id: storeId, name, cover: picture && this.shown.show(picture), pence, was, ends })),
        failed,
      };
    });
  }

  /** Asks the stores, leaving alone any asked in the last few hours unless `force` is true. */
  load(force: boolean): Promise<StoreNews[]> {
    this.loading ??= this.ask(force).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private async ask(force: boolean): Promise<StoreNews[]> {
    if (!this.gate.online) return this.get();
    const due = this.feeds.filter(({ id }) => {
      const sale = this.current(id);
      return force || !sale || this.over(sale) || this.now() - Date.parse(sale.checkedAt) >= KEEP_NEWS_FOR;
    });
    await Promise.all(
      due.map(async (feed) => {
        try {
          const response = (address: string) => this.request(address);
          const sale = await feed.get(async (address) => (await response(address)).json(), async (address) => (await response(address)).text());
          this.save(feed, sale);
          this.failed.delete(feed.id);
        } catch {
          // Going Offline partway isn't a problem with the store.
          if (this.gate.online) this.failed.add(feed.id);
        }
      }),
    );
    if (due.length) {
      const kept = this.feeds.flatMap(({ id }) => this.saved(id) ?? []);
      await this.pictures.keepOnly(kept.flatMap(({ banner, games }) => [banner ?? [], ...games.map(({ picture }) => picture ?? [])].flat())).catch(() => {});
    }
    return this.get();
  }

  private async request(address: string): Promise<Response> {
    const response = await this.gate.request(address, 'Checked for sales', { signal: AbortSignal.timeout(WAIT) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`A store answered ${response.status}.`);
    }
    return response;
  }

  private save({ id, pictureHosts }: SaleFeed, sale: Sale): void {
    const onStore = (address: string | null) => addressOn(address, pictureHosts, true);
    const games = sale.games.filter(({ ends }) => !this.ended(ends)).map((game) => ({ ...game, picture: onStore(game.picture) }));
    this.db
      ?.prepare('INSERT OR REPLACE INTO news (store, value, checked_at) VALUES (?, ?, ?)')
      .run(id, JSON.stringify({ ...sale, banner: onStore(sale.banner), games }), new Date(this.now()).toISOString());
  }

  private saved(store: StoreId): SavedSale | null {
    try {
      const row = this.db?.prepare('SELECT value, checked_at FROM news WHERE store = ?').get(store);
      return row ? { ...(JSON.parse(String(row.value)) as Sale), checkedAt: String(row.checked_at) } : null;
    } catch {
      return null;
    }
  }

  /** The saved answer, if it is recent enough to go by. */
  private current(store: StoreId): SavedSale | null {
    const sale = this.saved(store);
    const age = this.now() - Date.parse(sale?.checkedAt ?? '');
    // A date in the future means the clock has changed, so it can't be trusted.
    return age >= 0 && age < TOO_OLD ? sale : null;
  }

  private ended(ends: string | null): boolean {
    return ends !== null && Date.parse(ends) <= this.now();
  }

  private over({ games }: Sale): boolean {
    return games.length > 0 && games.every(({ ends }) => this.ended(ends));
  }

  /** The file behind a picture's address from `get`. Null for anything else. */
  pictureFile(address: string): Promise<string | null> {
    return this.shown.file(address);
  }

  /** Opens a store's page of games on sale in the owner's browser. */
  async openSale(store: StoreId): Promise<ActionResult> {
    const page = this.feeds.find(({ id }) => id === store)?.page;
    return this.open(page ?? null, `${STORE_NAMES[store]}’s sale page`);
  }

  /** Opens one game's page. Only pages that came from that store's own answer. */
  async openGame(store: StoreId, gameId: string): Promise<ActionResult> {
    const game = this.saved(store)?.games.find(({ storeId }) => storeId === gameId);
    const hosts = this.feeds.find(({ id }) => id === store)?.pageHosts ?? [];
    return this.open(game ? addressOn(game.page, hosts) : null, game ? `${game.name} on ${STORE_NAMES[store]}` : 'That page');
  }

  private async open(page: string | null, what: string): Promise<ActionResult> {
    if (!page) return { ok: false, message: 'Aether can’t find that page any more. Refresh News, then try again.' };
    try {
      await this.openAddress(page);
      return { ok: true, message: `Opened ${what} in your browser.` };
    } catch {
      return { ok: false, message: `${what} didn’t open. Try again.` };
    }
  }
}
