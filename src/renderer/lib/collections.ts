import type { LibraryGame, Shelves } from '../../shared/home';

/** What the Library is showing: one of its own groups, or the id of one of the owner's collections. */
export type ShelfId = 'all' | 'favourites' | 'apps' | number;

export const NO_SHELVES: Shelves = { favourites: [], collections: [] };

/** The same as in src-tauri/core/src/collections.rs. */
export const LONGEST_NAME = 30;

/** Everything on one shelf. Favourites and collections can have apps in them too. */
export function onShelf(games: LibraryGame[], shelf: ShelfId, { favourites, collections }: Shelves): LibraryGame[] {
  if (shelf === 'all') return games.filter((game) => game.kind === 'game');
  if (shelf === 'apps') return games.filter((game) => game.kind === 'app');
  const chosen = new Set(shelf === 'favourites' ? favourites : collections.find(({ id }) => id === shelf)?.games);
  return games.filter((game) => chosen.has(game.id));
}

/** The shelf itself if it's still there, or every game if it isn't. */
export function shelfToShow(shelf: ShelfId, hasApps: boolean, { collections }: Shelves): ShelfId {
  if (shelf === 'apps') return hasApps ? shelf : 'all';
  return typeof shelf === 'number' && !collections.some(({ id }) => id === shelf) ? 'all' : shelf;
}
