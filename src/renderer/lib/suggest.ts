import type { LibraryGame, Shelves, StoreId } from '../../shared/home';
import { onShelf } from './collections';
import { nameList, timePlayed } from './game';
import { byStores } from './library';
import { byOwners } from './people';
import { tagsFor } from './tags';

/** How much a game has been played. `little` is under 2 hours, and `ago` is not in the last 3 months. */
export type PlayedFilter = 'any' | 'never' | 'little' | 'ago';

export const PLAYED: Record<Exclude<PlayedFilter, 'any'>, string> = { never: 'Not played yet', little: 'Under 2 hours', ago: 'Not in 3 months' };

export interface SuggestFilters {
  played: PlayedFilter;
  /** Only games that are ready to play. */
  installed: boolean;
  /** Every game, the favourites, or the id of one of the owner's collections. */
  shelf: 'all' | 'favourites' | number;
  /** Any number of stores. None means every store. */
  stores: StoreId[];
  /** Ids of connected accounts. None means every account. */
  owners: string[];
  /** Only games with all of these. */
  tags: string[];
}

export const NO_FILTERS: SuggestFilters = { played: 'any', installed: false, shelf: 'all', stores: [], owners: [], tags: [] };

/** Each game's tags, by its id. */
export type GameTags = Record<string, string[]>;

const LITTLE = 2 * 60;
const DAY = 24 * 60 * 60 * 1000;
const AGO = 91 * DAY;
/** A game played this recently doesn't need suggesting. */
const RECENT = 7 * DAY;

/** Whether there is any record of play. Without one, nobody can say that it hasn't been played. */
export const hasRecord = (game: LibraryGame) => game.minutesPlayed !== null || game.lastPlayed !== null;

const unplayed = (game: LibraryGame) => game.minutesPlayed === 0 && !game.lastPlayed;

const since = (game: LibraryGame, now: Date) => (game.lastPlayed ? now.getTime() - Date.parse(game.lastPlayed) : null);

export function fitsPlayed(game: LibraryGame, played: PlayedFilter, now: Date): boolean {
  if (played === 'never') return unplayed(game);
  // Aether can't tell what came before it started timing.
  if (played === 'little') return !game.minutesTimed && game.minutesPlayed !== null && game.minutesPlayed > 0 && game.minutesPlayed < LITTLE;
  if (played === 'ago') return (since(game, now) ?? 0) > AGO;
  return true;
}

/** The games that fit every filter. Apps never do. */
export function fitting(games: LibraryGame[], filters: SuggestFilters, tags: GameTags, shelves: Shelves, now: Date): LibraryGame[] {
  return byOwners(byStores(onShelf(games, filters.shelf, shelves), filters.stores), filters.owners).filter(
    (game) =>
      game.kind === 'game' &&
      (!filters.installed || game.installed) &&
      fitsPlayed(game, filters.played, now) &&
      filters.tags.every((tag) => tags[game.id]?.includes(tag)),
  );
}

/** Filters that point at something that has gone, such as a deleted collection, are left out. */
export function stillThere(filters: SuggestFilters, shelves: Shelves, accounts: string[]): SuggestFilters {
  const gone = typeof filters.shelf === 'number' && !shelves.collections.some(({ id }) => id === filters.shelf);
  return { ...filters, shelf: gone ? 'all' : filters.shelf, owners: filters.owners.filter((id) => accounts.includes(id)) };
}

/** How many games have each tag, the most common first. */
export function commonTags(games: LibraryGame[], tags: GameTags): string[] {
  const counts = new Map<string, number>();
  for (const { id, kind } of games) if (kind === 'game') for (const tag of tags[id] ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].toSorted(([, a], [, b]) => b - a).map(([tag]) => tag);
}

/** A game the owner has played that another is like. */
export interface Likeness {
  game: LibraryGame;
  /** From 0 to 1. */
  score: number;
  /** The tags they share, the least common in the library first. */
  shared: string[];
}

/**
 * For each game, the one with at least 2 hours of play that it is most like. Sharing a tag that few games have says more
 * than sharing one that most have, and more time played counts for more.
 */
export function likenesses(games: LibraryGame[], tags: GameTags): Map<string, Likeness> {
  const tagged = games.filter((game) => game.kind === 'game' && tags[game.id]?.length);
  const counts = new Map<string, number>();
  for (const { id } of tagged) for (const tag of tags[id]!) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  // 0 for a tag that every game has.
  const weight = (tag: string) => Math.log(tagged.length / counts.get(tag)!);
  const total = (ids: string[]) => ids.reduce((sum, tag) => sum + weight(tag), 0);

  const played = tagged.filter((game) => (game.minutesPlayed ?? 0) >= LITTLE);
  const most = Math.log(Math.max(LITTLE, ...played.map((game) => game.minutesPlayed!)));
  const found = new Map<string, Likeness>();
  for (const game of tagged) {
    const mine = total(tags[game.id]!);
    let best: Likeness | undefined;
    for (const other of played) {
      if (other.id === game.id) continue;
      const shared = tags[game.id]!.filter((tag) => weight(tag) > 0 && tags[other.id]!.includes(tag));
      if (!shared.length) continue;
      const score = (total(shared) / Math.sqrt(mine * total(tags[other.id]!))) * (Math.log(other.minutesPlayed!) / most);
      if (score > (best?.score ?? 0)) best = { game: other, score, shared };
    }
    if (best) found.set(game.id, { ...best, shared: best.shared.toSorted((a, b) => weight(b) - weight(a)) });
  }
  return found;
}

/** Always the same number from 0 to 1 for the same game and seed, so that a suggestion stays put while the page is open. */
function luck(id: string, seed: number): number {
  let hash = seed | 0;
  for (const letter of id) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32;
}

/** The best to suggest first. Some of it is luck, so that it isn't the same every time. */
export function inOrder(games: LibraryGame[], like: Map<string, Likeness>, now: Date, seed: number): LibraryGame[] {
  const score = (game: LibraryGame) => {
    const ago = since(game, now);
    return 0.8 * (like.get(game.id)?.score ?? 0) + (game.installed ? 0.3 : 0) + (unplayed(game) ? 0.2 : 0) - (ago !== null && ago < RECENT ? 0.8 : 0) + 1.5 * luck(game.id, seed);
  };
  const scores = new Map(games.map((game) => [game.id, score(game)]));
  return games.toSorted((a, b) => scores.get(b.id)! - scores.get(a.id)!);
}

/** The main suggestion and up to 5 others. */
const AT_ONCE = 6;

/** What to show after asking for others `turn` times. The first one is different each time, and it goes round again at the end. */
export function shownOn(games: LibraryGame[], turn: number): LibraryGame[] {
  if (games.length < 2) return games;
  const start = (turn * Math.min(AT_ONCE, games.length - 1)) % games.length;
  return [...games.slice(start), ...games.slice(0, start)].slice(0, AT_ONCE);
}

/** Enough alike to be worth saying so. */
const ALIKE = 0.35;

/** Why a game was suggested. It only says what Aether knows. */
export function reasonFor(game: LibraryGame, like: Likeness | undefined, favourite: boolean, now: Date): string {
  if (like && like.score >= ALIKE) {
    const names = like.shared.slice(0, 2).flatMap((id) => tagsFor([id]).map(({ name }) => name));
    return `You’ve played ${like.game.name} for ${timePlayed(like.game.minutesPlayed!)}, and both are tagged ${nameList(names)}.`;
  }
  if (favourite) return 'It’s one of your favourites.';
  if (unplayed(game)) return 'You have it, but you haven’t played it yet.';
  if ((since(game, now) ?? 0) > AGO) return 'You haven’t played it for over 3 months.';
  return 'Picked by chance from the games that fit.';
}
