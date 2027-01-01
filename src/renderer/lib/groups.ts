import { STORE_NAMES, type Collection, type LibraryGame, type StoreId } from '../../shared/home';
import type { GroupId } from '../../shared/layout';
import { LIBRARY_IDS } from './store';

export const GROUP_NAMES: Record<GroupId, string> = { none: 'No headings', store: 'By store', maker: 'By maker', collection: 'By collection' };

/** Who made each game, by its id. */
export type GameMakers = Record<string, string>;

export interface Group {
  /** Tells apart the same game under two headings. */
  id: string;
  title: string;
  /** In the order they were given. Never empty. */
  games: LibraryGame[];
  /** Only there for one of the owner's collections. */
  collection?: Collection;
}

const names = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' });
const some = (groups: Group[]) => groups.filter(({ games }) => games.length > 0);

/** A game from two stores is under both. With stores chosen in the filter, only those have headings. */
export function byStore(games: LibraryGame[], chosen: StoreId[]): Group[] {
  const stores = [...LIBRARY_IDS, 'own' as const].filter((id) => !chosen.length || chosen.includes(id));
  return some(stores.map((id) => ({ id: `store-${id}`, title: STORE_NAMES[id], games: games.filter(({ stores }) => stores.includes(id)) })));
}

/** A game in two collections is under both, and the ones in none come last. */
export function byCollection(games: LibraryGame[], collections: Collection[]): Group[] {
  const sets = collections.map((collection) => ({ collection, ids: new Set(collection.games) }));
  return some([
    ...sets.map(({ collection, ids }) => ({ id: `collection-${collection.id}`, title: collection.name, games: games.filter(({ id }) => ids.has(id)), collection })),
    { id: 'collection-none', title: 'Not in a collection', games: games.filter(({ id }) => !sets.some(({ ids }) => ids.has(id))) },
  ]);
}

/** From A to Z. Makers with only one game here share a heading, so that the page isn't mostly headings. */
export function byMaker(games: LibraryGame[], makers: GameMakers): Group[] {
  const all = new Map<string, LibraryGame[]>();
  for (const game of games) {
    const maker = makers[game.id];
    if (maker) all.set(maker, [...(all.get(maker) ?? []), game]);
  }
  const alone = (game: LibraryGame) => all.get(makers[game.id] ?? '')?.length === 1;
  return some([
    ...[...all].filter(([, made]) => made.length > 1).toSorted(([a], [b]) => names.compare(a, b)).map(([maker, made]) => ({ id: `maker-${maker}`, title: maker, games: made })),
    { id: 'one-game', title: 'Makers with one game', games: games.filter(alone) },
    { id: 'no-maker', title: 'Maker not known', games: games.filter(({ id }) => !makers[id]) },
  ]);
}
