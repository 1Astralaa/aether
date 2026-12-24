import { STORE_NAMES, type ActionResult, type LibraryGame, type LibraryScan } from '../shared/home.js';
import type { FoundGame, StoreAdapter, StoreScan } from './stores/adapter.js';

export const ART_SCHEME = 'aether-art';

/** Everything found on this PC, from every store. */
export class Library {
  private readonly games = new Map<string, { adapter: StoreAdapter; game: FoundGame }>();
  private latest: LibraryScan | null = null;
  private scanning: Promise<LibraryScan> | null = null;

  constructor(
    private readonly adapters: StoreAdapter[],
    private readonly openAddress: (address: string) => Promise<void>,
  ) {}

  /** The last scan, or a new one if there hasn't been one yet. */
  async get(): Promise<LibraryScan> {
    return this.latest ?? this.scan();
  }

  /** Two scans at once would only do the same work twice, so the second waits for the first. */
  scan(): Promise<LibraryScan> {
    this.scanning ??= this.scanAll().finally(() => {
      this.scanning = null;
    });
    return this.scanning;
  }

  private async scanAll(): Promise<LibraryScan> {
    const scans = await Promise.all(
      this.adapters.map(async (adapter): Promise<{ adapter: StoreAdapter; scan: StoreScan }> => {
        try {
          return { adapter, scan: await adapter.scan() };
        } catch {
          const problem = `${STORE_NAMES[adapter.id]} couldn’t be checked. Try scanning again.`;
          return { adapter, scan: { found: true, games: [], problems: [problem] } };
        }
      }),
    );
    this.games.clear();
    for (const { adapter, scan } of scans) {
      for (const game of scan.games) this.games.set(`${adapter.id}:${game.storeId}`, { adapter, game });
    }
    this.latest = {
      games: [...this.games].map(([id, { adapter, game }]) => describe(id, adapter, game)),
      storesChecked: this.adapters.map(({ id }) => id),
      storesFound: scans.filter(({ scan }) => scan.found).map(({ adapter }) => adapter.id),
      problems: scans.flatMap(({ scan }) => scan.problems),
      scannedAt: new Date().toISOString(),
    };
    return this.latest;
  }

  /** Only starts games that a store's own records point to. */
  async play(id: string): Promise<ActionResult> {
    const entry = this.games.get(id);
    if (!entry) return { ok: false, message: 'Aether can’t find that game any more. Scan again in Settings.' };
    const { adapter, game } = entry;
    const store = STORE_NAMES[adapter.id];
    try {
      await this.openAddress(adapter.launchAddress(game.storeId));
      return { ok: true, message: `Asked ${store} to start ${game.name}.` };
    } catch {
      return { ok: false, message: `${game.name} didn’t start. Check that ${store} opens, then try again.` };
    }
  }

  /** The picture file behind an address from `describe`, or null for anything else. */
  artFile(address: string): string | null {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return null;
    }
    const [, storeId, picture] = url.pathname.split('/');
    const game = this.games.get(`${url.host}:${storeId}`)?.game;
    if (picture === 'cover') return game?.coverFile ?? null;
    if (picture === 'hero') return game?.heroFile ?? null;
    return null;
  }
}

function describe(id: string, adapter: StoreAdapter, game: FoundGame): LibraryGame {
  const art = `${ART_SCHEME}://${adapter.id}/${game.storeId}`;
  return {
    id,
    name: game.name,
    kind: game.kind,
    cover: game.coverFile && `${art}/cover`,
    hero: game.heroFile && `${art}/hero`,
    stores: [adapter.id],
    installed: true,
    sizeBytes: game.sizeBytes,
    // Aether doesn't time games yet.
    minutesPlayed: null,
    minutesThisWeek: null,
    lastPlayed: game.lastPlayed,
  };
}
