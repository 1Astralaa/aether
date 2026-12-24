import type { LibraryGame, StoreGame, StoreId } from '../../shared/home';
import { cheapest } from './home';
import { searchGames } from './library';

export const STORE_IDS: StoreId[] = ['steam', 'epic', 'gog', 'xbox'];

const sells = (game: StoreGame, store: StoreId) => game.prices.some((price) => price.store === store);

/** Games sold by any of the chosen stores, or by any store when none are chosen. `several` leaves out games that only one store sells. */
export function shopGames(games: StoreGame[], chosen: StoreId[], query: string, several = false): StoreGame[] {
  return searchGames(games, query).filter(
    (game) => game.prices.length > (several ? 1 : 0) && (!chosen.length || chosen.some((store) => sells(game, store))),
  );
}

/** The cheapest price at the chosen stores, or anywhere when none are chosen. */
export function bestPrice(game: StoreGame, chosen: StoreId[]) {
  return cheapest(chosen.length ? game.prices.filter(({ store }) => chosen.includes(store)) : game.prices);
}

/** What to say about one store: how many of its games are loaded, and how many of the owner's are from it. */
export function storeLines(store: StoreId, library: LibraryGame[], games: StoreGame[] | null): string[] {
  const mine = library.filter((game) => game.kind === 'game' && game.stores.includes(store)).length;
  const lines = [mine ? `${mine} in your library` : 'No games found yet'];
  if (games) lines.unshift(`${games.filter((game) => sells(game, store)).length} loaded`);
  return lines;
}
