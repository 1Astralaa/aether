import { STORE_NAMES, type HomeData, type LibraryGame, type StoreAccount, type StoreGame, type StoreId } from '../../shared/home';
import { nameList } from './game';
import { cheapest } from './home';
import { searchGames } from './library';
import { readTags } from './tags';

/** The ones with games for sale. */
export const STORE_IDS: StoreId[] = ['steam', 'epic', 'gog', 'xbox'];
/** The ones whose games can be in the library. Riot only has free games of its own, so the Store leaves it out. */
export const LIBRARY_IDS: StoreId[] = [...STORE_IDS, 'riot'];

const sells = (game: StoreGame, store: StoreId) => game.prices.some((price) => price.store === store);

const hasTags = (game: StoreGame, tags: string[]) => tags.every((tag) => game.tags?.includes(tag));

/** Games with the search in their name, or with the tags it mentions. "Doom fps" finds shooters with Doom in their name. */
function searchShop(games: StoreGame[], query: string): StoreGame[] {
  const typed = readTags(query);
  if (!typed.tags.length) return searchGames(games, query);
  const found = new Set([...searchGames(games, query), ...searchGames(games, typed.rest).filter((game) => hasTags(game, typed.tags))]);
  return games.filter((game) => found.has(game));
}

/** The prices the Store can be filtered by, in pounds. */
export const PRICE_LIMITS = [5, 10, 20];

/**
 * Games sold by any of the chosen stores, or by any store when none are chosen. `several` leaves out games that only one
 * store sells, `tags` leaves out games without all of those tags, and `under` leaves out games that cost that many pounds or
 * more at the chosen stores.
 */
export function shopGames(games: StoreGame[], chosen: StoreId[], query: string, several = false, tags: string[] = [], under: number | null = null): StoreGame[] {
  return searchShop(games, query).filter(
    (game) =>
      game.prices.length > (several ? 1 : 0) &&
      (!chosen.length || chosen.some((store) => sells(game, store))) &&
      hasTags(game, tags) &&
      (under === null || bestPrice(game, chosen)!.pence < under * 100),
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

/** The stores known to sell a game, in the usual order. */
export const soldOn = (game: StoreGame): StoreId[] => STORE_IDS.filter((id) => sells(game, id));

/** Such as "On 3 stores", or empty when only one is known to sell it. */
export function severalLine(game: StoreGame): string {
  const { length } = soldOn(game);
  return length > 1 ? `On ${length} stores` : '';
}

/** The stores with the lowest price. Empty when there is nothing to compare. */
export function cheapestStores(game: StoreGame): StoreId[] {
  const lowest = Math.min(...game.prices.map(({ pence }) => pence));
  const found = game.prices.filter(({ pence }) => pence === lowest).map(({ store }) => store);
  return found.length < game.prices.length ? found : [];
}

/** Where to get a game: "On Steam", "Cheapest on GOG" or "Same price on Steam and GOG". */
export function priceLine(game: StoreGame): string {
  const lowest = cheapestStores(game);
  const names = nameList((lowest.length ? lowest : soldOn(game)).map((id) => STORE_NAMES[id]));
  if (lowest.length) return `Cheapest on ${names}`;
  return `${game.prices.length > 1 ? 'Same price on' : 'On'} ${names}`;
}

const SHORT = 500;

/** The first paragraphs of a long description, cut between words only if the first is very long. */
export function shortened(description: string): string {
  if (description.length <= SHORT * 1.4) return description;
  const end = description.lastIndexOf('\n\n', SHORT);
  if (end > 80) return description.slice(0, end);
  const space = description.lastIndexOf(' ', SHORT);
  return `${description.slice(0, space > 0 ? space : SHORT)}…`;
}

/** Such as "3 August 2023". */
export const releaseDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The stores with an account to connect that the owner hasn't connected. Aether only opens their window once they have. */
export function notConnected(accounts: StoreAccount[]): StoreId[] {
  return accounts.filter(({ state }) => state === 'ready' || state === 'hidden').map(({ store }) => store);
}

/** The last games the owner looked at, newest first. Leaves out any that no store lists with a price any more. */
export const viewedGames = (store: HomeData['store']): StoreGame[] => (store?.viewed ?? []).flatMap((id) => store?.games.find((game) => game.id === id && bestPrice(game, [])) ?? []);
