import type { LibraryGame, Shelves } from '../../shared/home';
import { notHidden } from './collections';
import { plain, searchGames, sortGames } from './library';

/** Words that say nothing about which game it is. */
const COMMON = new Set(['a', 'an', 'and', 'of', 'the', 'in', 'to', 'edition', 'game', 'year', 'complete', 'deluxe', 'definitive', 'ultimate', 'gold', 'remastered', 'pc', 'windows']);

const wordsIn = (name: string) => new Set(plain(name).split(/[^\p{L}\p{N}]+/u).filter((word) => word && !COMMON.has(word)));

/** From 0 to 1: how much of the shorter name is in the other. */
export function alike(a: string, b: string): number {
  const [one, two] = [wordsIn(a), wordsIn(b)];
  const shortest = Math.min(one.size, two.size);
  return shortest ? [...one].filter((word) => two.has(word)).length / shortest : 0;
}

/** Cards that could be the same game. Two from one store never are, because each store lists a game once. */
export function joinable(game: LibraryGame, library: LibraryGame[], shelves: Shelves): LibraryGame[] {
  return notHidden(library, shelves).filter((other) => other.id !== game.id && other.kind === game.kind && !other.stores.some((store) => game.stores.includes(store)));
}

const MOST = 6;

/** The ones to offer: whatever matches the search, or the ones with the most similar names. */
export function offered(game: LibraryGame, others: LibraryGame[], query: string): LibraryGame[] {
  if (query.trim()) return sortGames(searchGames(others, query), 'name').slice(0, MOST);
  const close = others.map((other) => ({ other, score: alike(game.name, other.name) })).filter(({ score }) => score >= 0.5);
  return close.toSorted((a, b) => b.score - a.score).slice(0, MOST).map(({ other }) => other);
}
