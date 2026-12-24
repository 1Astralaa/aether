import { STORE_NAMES, type LibraryGame, type LibraryScan } from '../../shared/home';

export const SORTS = { recent: 'Recently played', name: 'Name', size: 'Largest first' } as const;
export type SortId = keyof typeof SORTS;

const names = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' });
const byName = (a: LibraryGame, b: LibraryGame) => names.compare(a.name, b.name);
const lastPlayed = (game: LibraryGame) => (game.lastPlayed ? Date.parse(game.lastPlayed) : 0);

const ORDER: Record<SortId, (a: LibraryGame, b: LibraryGame) => number> = {
  recent: (a, b) => lastPlayed(b) - lastPlayed(a) || byName(a, b),
  name: byName,
  size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0) || byName(a, b),
};

export function sortGames(games: LibraryGame[], sort: SortId): LibraryGame[] {
  return games.toSorted(ORDER[sort]);
}

/** Ignores capitals, accents and apostrophes, so "pokemon" finds "Pokémon". */
const plain = (words: string) => words.normalize('NFD').replace(/\p{M}|['’]/gu, '').toLowerCase().trim();

/** Games whose name has every word of the search in it. */
export function searchGames<G extends { name: string }>(games: G[], query: string): G[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return games;
  return games.filter((game) => {
    const name = plain(game.name);
    return words.every((word) => name.includes(word));
  });
}

/** Counted the way Windows and Steam count, so the numbers match. */
export function sizeLine(bytes: number | null): string {
  if (bytes === null) return 'Not known';
  const mb = bytes / 1024 ** 2;
  if (mb < 1) return 'Under 1 MB';
  return mb < 1024 ? `${Math.round(mb)} MB` : `${(mb / 1024).toFixed(1)} GB`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const gameCount = (n: number) => count(n, 'game', 'games');

/** Such as "7 games and 1 app from Steam". */
export function foundLine(scan: LibraryScan): string {
  if (!scan.storesFound.length) return 'Steam wasn’t found on this PC';
  const apps = scan.games.filter((game) => game.kind === 'app').length;
  const games = gameCount(scan.games.length - apps);
  const stores = scan.storesFound.map((id) => STORE_NAMES[id]).join(', ');
  return `${games}${apps ? ` and ${count(apps, 'app', 'apps')}` : ''} from ${stores}`;
}
