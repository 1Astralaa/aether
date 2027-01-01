import type { LibraryGame, Shelves } from '../../shared/home';

/** What the Library is showing: one of its own groups, or the id of one of the owner's collections. */
export type ShelfId = 'all' | 'favourites' | 'apps' | 'hidden' | number;

export const NO_SHELVES: Shelves = { favourites: [], collections: [], hidden: [], pinned: [], next: [], top: [] };

/** The same as in src-tauri/core/src/collections.rs. */
export const LONGEST_NAME = 30;

/** Everything the owner hasn't hidden. */
export function notHidden(games: LibraryGame[], { hidden }: Shelves): LibraryGame[] {
  if (!hidden.length) return games;
  const out = new Set(hidden);
  return games.filter((game) => !out.has(game.id));
}

/** Everything on one shelf. Favourites and collections can have apps in them too. Hidden games are only on their own. */
export function onShelf(all: LibraryGame[], shelf: ShelfId, shelves: Shelves): LibraryGame[] {
  const { favourites, collections, hidden } = shelves;
  if (shelf === 'hidden') return all.filter((game) => hidden.includes(game.id));
  const games = notHidden(all, shelves);
  if (shelf === 'all') return games.filter((game) => game.kind === 'game');
  if (shelf === 'apps') return games.filter((game) => game.kind === 'app');
  const chosen = new Set(shelf === 'favourites' ? favourites : collections.find(({ id }) => id === shelf)?.games);
  return games.filter((game) => chosen.has(game.id));
}

/** The shelf itself if it's still there, or every game if it isn't. */
export function shelfToShow(shelf: ShelfId, hasApps: boolean, { collections, hidden }: Shelves): ShelfId {
  if (shelf === 'hidden') return hidden.length ? shelf : 'all';
  if (shelf === 'apps') return hasApps ? shelf : 'all';
  return typeof shelf === 'number' && !collections.some(({ id }) => id === shelf) ? 'all' : shelf;
}
