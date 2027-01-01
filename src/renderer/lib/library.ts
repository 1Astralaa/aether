import { STORE_NAMES, type TrophyStart, type Drive, type InstallSize, type LibraryGame, type LibraryScan, type StoreAccount, type StoreId } from '../../shared/home';
import type { SortId } from '../../shared/layout';
import type { PageId } from '../pages/pages';
import type { GameRatings } from './reviews';

/** In the order they are listed. */
export const SORTS: Record<SortId, string> = {
  recent: 'Recently played',
  oldest: 'Longest since played',
  closest: 'Closest to 100%',
  name: 'A to Z',
  reverse: 'Z to A',
  most: 'Most played',
  least: 'Least played',
  size: 'Largest first',
  smallest: 'Smallest first',
  rated: 'Your highest rated',
};

const names = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' });
const byName = (a: LibraryGame, b: LibraryGame) => names.compare(a.name, b.name);
const lastPlayed = (game: LibraryGame) => (game.lastPlayed ? Date.parse(game.lastPlayed) : 0);

/** The lowest first, with games it isn't known for at the end. */
const lowest = (value: (game: LibraryGame) => number | null) => (a: LibraryGame, b: LibraryGame) => {
  const [first, second] = [value(a), value(b)];
  if (first === null || second === null) return Number(first === null) - Number(second === null) || byName(a, b);
  return first - second || byName(a, b);
};

/** How far through each game's achievements the owner is, by its id. */
export type GameProgress = ReadonlyMap<string, TrophyStart>;

/** The nearest to 100% first. Finished games come after those, because there's nothing left to do in them, then games with no achievements or none that Aether can read. */
const closest = (progress: GameProgress) => (a: LibraryGame, b: LibraryGame) => {
  const [first, second] = [progress.get(a.id), progress.get(b.id)];
  const group = (one?: TrophyStart) => (!one ? 2 : one.unlocked === one.total ? 1 : 0);
  if (!first || !second || group(first) !== group(second)) return group(first) - group(second) || byName(a, b);
  // With the same share, the fewest left.
  return second.unlocked * first.total - first.unlocked * second.total || first.total - first.unlocked - (second.total - second.unlocked) || byName(a, b);
};

/** Such as "91%, 44 of 48 unlocked". Rounded down, so that only a finished game says 100%. */
export const progressLine = ({ unlocked, total }: TrophyStart) => `${Math.floor((unlocked / total) * 100)}%, ${unlocked} of ${total} unlocked`;

const ORDER: Record<Exclude<SortId, 'closest' | 'rated'>, (a: LibraryGame, b: LibraryGame) => number> = {
  recent: (a, b) => lastPlayed(b) - lastPlayed(a) || byName(a, b),
  oldest: lowest((game) => lastPlayed(game) || null),
  most: (a, b) => (b.minutesPlayed ?? 0) - (a.minutesPlayed ?? 0) || byName(a, b),
  least: lowest((game) => game.minutesPlayed),
  name: byName,
  reverse: (a, b) => byName(b, a),
  size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0) || byName(a, b),
  smallest: lowest((game) => game.sizeBytes),
};

export function sortGames(games: LibraryGame[], sort: SortId, progress: GameProgress = new Map(), ratings: GameRatings = new Map()): LibraryGame[] {
  if (sort === 'rated') return games.toSorted((a, b) => (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0) || byName(a, b));
  return games.toSorted(sort === 'closest' ? closest(progress) : ORDER[sort]);
}

/** Ignores capitals, accents and apostrophes, so "pokemon" finds "Pokémon". */
export const plain = (words: string) => words.normalize('NFD').replace(/\p{M}|['’]/gu, '').toLowerCase().trim();

/** Games whose name has every word of the search in it. */
export function searchGames<G extends { name: string }>(games: G[], query: string): G[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return games;
  return games.filter((game) => {
    const name = plain(game.name);
    return words.every((word) => name.includes(word));
  });
}

/** The page to open for what is now in the search bar, or null to stay. `deeper` is whether a game or a developer is open on the page. */
export function searchPage(words: string, page: PageId, deeper: boolean): 'library' | 'store' | null {
  // Clearing a search only takes the words away.
  if (!words.trim()) return null;
  // The Store searches its own games.
  const results = page === 'store' ? 'store' : 'library';
  return page !== results || deeper ? results : null;
}

/** Counted the way Windows and Steam count, so the numbers match. */
export function sizeLine(bytes: number | null): string {
  if (bytes === null) return 'Not known';
  const mb = bytes / 1024 ** 2;
  if (mb < 1) return 'Under 1 MB';
  if (mb < 1024) return `${Math.round(mb)} MB`;
  const gb = mb / 1024;
  return gb < 1024 ? `${gb.toFixed(1)} GB` : `${(gb / 1024).toFixed(1)} TB`;
}

/** Whether a game fits on any of this PC's drives. True if its size or the drives aren't known, so that nobody is warned for nothing. */
export const fitsSomewhere = (size: InstallSize | null | undefined, drives: Drive[]): boolean => !size || !drives.length || drives.some(({ freeBytes }) => freeBytes >= size.bytes);

/** How much room there is for a game that isn't installed, and a warning if it won't fit. Null if there is nothing to say. */
export function roomLine(size: InstallSize | null | undefined, drives: Drive[]): { free: string; warning: string | null } | null {
  if (!drives.length) return null;
  const list = new Intl.ListFormat('en-GB');
  const free = `Free space: ${list.format(drives.map(({ name, freeBytes }) => `${sizeLine(freeBytes)} on ${name}`))}`;
  const small = size ? drives.filter(({ freeBytes }) => freeBytes < size.bytes) : [];
  if (!size || !small.length) return { free, warning: null };
  const needs = `It needs about ${sizeLine(size.bytes)}`;
  if (small.length < drives.length) return { free, warning: `${needs}, so it won’t fit on ${list.format(small.map(({ name }) => name.replace(':', '')))}.` };
  return { free, warning: `${needs}, so it won’t fit${drives.length > 1 ? ' on any drive' : ''} until you make room.` };
}

/** For a game that isn't installed, such as "About 2.1 GB once installed, from a 1.0 GB download". */
export function installSizeLine(size: InstallSize | null | undefined, store: string): string {
  if (!size) return `Not known yet. ${store} shows it before it installs.`;
  const download = size.downloadBytes === null ? '' : `, from a ${sizeLine(size.downloadBytes)} download`;
  return `About ${sizeLine(size.bytes)} once installed${download}`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const gameCount = (n: number) => count(n, 'game', 'games');

/** Such as "Steam is disconnected, so its games are hidden". */
export function hiddenLine(hidden: StoreId[]): string {
  const names = hidden.map((id) => STORE_NAMES[id]);
  return names.length === 1 ? `${names[0]} is disconnected, so its games are hidden` : `${new Intl.ListFormat('en-GB').format(names)} are disconnected, so their games are hidden`;
}

export type InstalledFilter = 'any' | 'yes' | 'no';

export function byInstalled(games: LibraryGame[], filter: InstalledFilter): LibraryGame[] {
  return filter === 'any' ? games : games.filter((game) => game.installed === (filter === 'yes'));
}

/** Games from any of the chosen stores, or every game when none are chosen. */
export function byStores(games: LibraryGame[], chosen: StoreId[]): LibraryGame[] {
  return chosen.length ? games.filter((game) => chosen.some((store) => game.stores.includes(store))) : games;
}

const andList = new Intl.ListFormat('en-GB');

/** Why a chosen store may show fewer games than the owner has there, or null if nothing is missing. */
export function limitLine(chosen: StoreId[], accounts: StoreAccount[], whole: StoreId[] = []): string | null {
  const inState = (...states: StoreAccount['state'][]) => chosen.filter((store) => accounts.some((account) => account.store === store && states.includes(account.state)));
  const hidden = inState('hidden');
  const partial = inState('unavailable', 'ready').filter((store) => !whole.includes(store));
  const ready = inState('ready');
  const lines = [];
  if (hidden.length) lines.push(`${hiddenLine(hidden)}.`);
  if (partial.length) lines.push(`From ${andList.format(partial.map((id) => STORE_NAMES[id]))}, Aether can only show games installed on this PC.`);
  if (ready.length) lines.push(`Connect ${andList.format(ready.map((id) => STORE_NAMES[id]))} in Settings to see the rest.`);
  return lines.join(' ') || null;
}

/** Installed ones from stores only, such as "7 games and 1 app from Steam". */
export function foundLine(scan: LibraryScan): string {
  if (!scan.storesFound.length) return 'No stores were found on this PC';
  const shown = scan.storesFound.filter((id) => !scan.storesHidden.includes(id));
  if (!shown.length) return hiddenLine(scan.storesHidden);
  const installed = scan.games.filter((game) => game.installed && game.installedFrom.some((id) => id !== 'own'));
  const apps = installed.filter((game) => game.kind === 'app').length;
  const games = gameCount(installed.length - apps);
  const stores = shown.filter((id) => installed.some((game) => game.installedFrom.includes(id))).map((id) => STORE_NAMES[id]);
  if (!stores.length) return 'No installed games found';
  return `${games}${apps ? ` and ${count(apps, 'app', 'apps')}` : ''} from ${new Intl.ListFormat('en-GB').format(stores)}`;
}
