import { STORE_NAMES, type ActionResult, type GameDetails, type LibraryGame, type LibraryScan, type StoreId } from '../shared/home.js';
import { sameName } from './same-name.js';
import type { FoundGame, OwnedGame, Program, StoreAdapter, StoreScan } from './stores/adapter.js';

export const ART_SCHEME = 'aether-art';

/** One store's copy of a game. */
interface Entry {
  adapter: StoreAdapter;
  game: FoundGame;
  installed: boolean;
}

/** What the owner's connected stores add to what is on this PC. */
export interface OwnedGames {
  owned(store: StoreId): OwnedGame[];
  isHidden(store: StoreId): boolean;
}

const NOTHING_OWNED: OwnedGames = { owned: () => [], isHidden: () => false };

/** Everything found on this PC, from every store, and everything connected stores say the owner has. */
export class Library {
  /** Every copy, by store and store id. */
  private readonly copies = new Map<string, Entry>();
  /** Each game's copies, by the id of the first. */
  private readonly games = new Map<string, Entry[]>();
  private latest: LibraryScan | null = null;
  private scanning: Promise<LibraryScan> | null = null;

  constructor(
    private readonly adapters: StoreAdapter[],
    private readonly openAddress: (address: string) => Promise<void>,
    private readonly accounts: OwnedGames = NOTHING_OWNED,
    private readonly start: (program: Program) => Promise<void> = async () => Promise.reject(new Error('Nothing can be started.')),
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

  /** A scan that starts from now, for when something has just changed. */
  async scanAgain(): Promise<LibraryScan> {
    await this.scanning?.catch(() => {});
    return this.scan();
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
    const entries = await Promise.all(scans.map(({ adapter, scan }) => this.withOwned(adapter, scan)));
    this.copies.clear();
    this.games.clear();
    // Checked last, so a store disconnected during the scan is left out.
    for (const entry of entries.flat()) {
      if (!this.accounts.isHidden(entry.adapter.id)) this.copies.set(copyId(entry), entry);
    }
    for (const copies of together([...this.copies.values()])) this.games.set(copyId(copies[0]!), copies);
    this.latest = {
      games: [...this.games].map(([id, copies]) => describe(id, copies)),
      storesChecked: this.adapters.map(({ id }) => id),
      storesFound: scans.filter(({ scan }) => scan.found).map(({ adapter }) => adapter.id),
      storesHidden: this.adapters.map(({ id }) => id).filter((id) => this.accounts.isHidden(id)),
      problems: scans.filter(({ adapter }) => !this.accounts.isHidden(adapter.id)).flatMap(({ scan }) => scan.problems),
      scannedAt: new Date().toISOString(),
    };
    return this.latest;
  }

  /** Installed games, then any others the owner has. The same game is never listed twice. */
  private async withOwned(adapter: StoreAdapter, scan: StoreScan): Promise<Entry[]> {
    const owned = new Map(this.accounts.owned(adapter.id).map((game) => [game.storeId, game]));
    const installed = scan.games.map((game): Entry => {
      const account = owned.get(game.storeId);
      owned.delete(game.storeId);
      // What is on this PC is newer, so the account only fills in what's missing.
      const { minutesPlayed, minutesTwoWeeks } = game.minutesPlayed === null && account ? account : game;
      return { adapter, installed: true, game: { ...game, minutesPlayed, minutesTwoWeeks, lastPlayed: game.lastPlayed ?? account?.lastPlayed ?? null } };
    });
    if (!owned.size || !adapter.describeOwned) return installed;
    try {
      return [...installed, ...(await adapter.describeOwned([...owned.values()])).map((game): Entry => ({ adapter, game, installed: false }))];
    } catch {
      scan.problems.push(`${STORE_NAMES[adapter.id]} games that aren’t installed couldn’t be shown. Try scanning again.`);
      return installed;
    }
  }

  /** Only for games a scan has found. */
  async details(id: string): Promise<GameDetails> {
    const nothing: GameDetails = { about: null, developers: [], achievements: null, problem: null };
    const copies = this.games.get(id);
    if (!copies) return nothing;
    const { adapter, game } = copies.find((copy) => copy.adapter.details) ?? copies[0]!;
    if (!adapter.details) return { ...nothing, problem: `Aether can’t read achievements from ${STORE_NAMES[adapter.id]}. Open ${STORE_NAMES[adapter.id]} to see them.` };
    try {
      const found = await adapter.details(game.storeId);
      const picture = (name: string | null) => name && `${ART_SCHEME}://${adapter.id}/${game.storeId}/achievement/${name}`;
      return { ...found, achievements: found.achievements?.map((one) => ({ ...one, picture: picture(one.picture) })) ?? null };
    } catch {
      return { ...nothing, problem: `${STORE_NAMES[adapter.id]}’s record of this ${game.kind} couldn’t be read. Close this page and open it again.` };
    }
  }

  /** Only starts games that a store's own records point to. `from` picks a copy when there is more than one. */
  async play(id: string, from: StoreId | null = null): Promise<ActionResult> {
    const copies = this.games.get(id);
    const copy = copies?.find(({ adapter, installed }) => installed && (from === null || adapter.id === from));
    if (!copies) return { ok: false, message: 'Aether can’t find that game any more. Scan again in Settings.' };
    if (!copy) return { ok: false, message: `${copies[0]!.game.name} isn’t installed${from ? ` from ${STORE_NAMES[from]}` : ' yet. Install it first'}.` };
    const { adapter, game } = copy;
    const store = STORE_NAMES[adapter.id];
    try {
      if (adapter.launchAddress) {
        await this.openAddress(adapter.launchAddress(game.storeId));
        return { ok: true, message: `Asked ${store} to start ${game.name}.` };
      }
      if (!adapter.program) throw new Error('No way to start it.');
      await this.start(adapter.program(game.storeId));
      return { ok: true, message: `Starting ${game.name}.` };
    } catch {
      return { ok: false, message: adapter.launchAddress ? `${game.name} didn’t start. Check that ${store} opens, then try again.` : `${game.name} didn’t start. Try starting it from the Windows Start menu.` };
    }
  }

  /** Hands over to the store's own app, which asks where to install it. */
  async install(id: string): Promise<ActionResult> {
    const copies = this.games.get(id);
    if (!copies) return { ok: false, message: 'Aether can’t find that game any more. Scan again in Settings.' };
    const { adapter, game } = copies.find((copy) => copy.adapter.installAddress) ?? copies[0]!;
    const store = STORE_NAMES[adapter.id];
    if (copies.some(({ installed }) => installed)) return { ok: false, message: `${game.name} is already installed.` };
    if (!adapter.installAddress) return { ok: false, message: `Aether can’t ask ${store} to install games. Open ${store} and install it there.` };
    try {
      await this.openAddress(adapter.installAddress(game.storeId));
      return { ok: true, message: `Asked ${store} to install ${game.name}. Carry on in ${store}.` };
    } catch {
      return { ok: false, message: `${store} didn’t open. Open it yourself, then install ${game.name} there.` };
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
    const [, storeId, picture, name] = url.pathname.split('/');
    const entry = this.copies.get(`${url.host}:${storeId}`);
    const game = entry?.game;
    if (picture === 'cover') return game?.coverFile ?? null;
    if (picture === 'hero') return game?.heroFile ?? null;
    if (picture === 'achievement' && entry && game && name) return entry.adapter.achievementPicture?.(game.storeId, name) ?? null;
    return null;
  }
}

const copyId = ({ adapter, game }: Entry) => `${adapter.id}:${game.storeId}`;

/** Puts copies of one game from different stores together, by name. Two games with one name at the same store stay apart. */
function together(entries: Entry[]): Entry[][] {
  const games: Entry[][] = [];
  const byName = new Map<string, Entry[]>();
  for (const entry of entries) {
    const name = sameName(entry.game.name);
    const key = name && `${entry.game.kind} ${name}`;
    const copies = byName.get(key);
    if (key && copies && !copies.some(({ adapter }) => adapter === entry.adapter)) {
      copies.push(entry);
      continue;
    }
    const alone = [entry];
    games.push(alone);
    if (key && !copies) byName.set(key, alone);
  }
  return games;
}

/** Adds up what is known. Null if nothing is. */
function total(values: (number | null)[]): number | null {
  const known = values.filter((value) => value !== null);
  return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
}

function describe(id: string, copies: Entry[]): LibraryGame {
  const { name, kind } = copies[0]!.game;
  const installed = copies.filter((copy) => copy.installed);
  const art = (picture: 'cover' | 'hero') => {
    const copy = copies.find(({ game }) => (picture === 'cover' ? game.coverFile : game.heroFile));
    return copy ? `${ART_SCHEME}://${copy.adapter.id}/${copy.game.storeId}/${picture}` : null;
  };
  return {
    id,
    name,
    kind,
    cover: art('cover'),
    hero: art('hero'),
    stores: copies.map(({ adapter }) => adapter.id),
    installed: installed.length > 0,
    installedFrom: installed.map(({ adapter }) => adapter.id),
    sizeBytes: total(installed.map(({ game }) => game.sizeBytes)),
    minutesPlayed: total(copies.map(({ game }) => game.minutesPlayed)),
    minutesTwoWeeks: total(copies.map(({ game }) => game.minutesTwoWeeks)),
    // Aether doesn't time games yet, and stores only give totals.
    minutesThisWeek: null,
    lastPlayed: copies.reduce<string | null>((latest, { game }) => (game.lastPlayed && (!latest || game.lastPlayed > latest) ? game.lastPlayed : latest), null),
  };
}
