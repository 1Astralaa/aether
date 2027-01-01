import type { LibraryGame, Shelves } from '../../shared/home';
import { onShelf } from './collections';

export const LEAST_ON_WHEEL = 2;
export const MOST_ON_WHEEL = 12;
/** How many it starts with, so that each picture can still be seen. */
const TO_START = 8;
/** Whole turns before it slows down and stops. */
const TURNS = 6;

/** Where the wheel's games can come from. A number is one of the owner's collections. */
export type WheelSource = 'next' | 'favourites' | 'installed' | 'unplayed' | number;

const NAMES = { next: 'Play next', favourites: 'Favourites', installed: 'Installed games', unplayed: 'Not played yet' };

/** Only games that aren't hidden. */
function from(source: WheelSource, library: LibraryGame[], shelves: Shelves): LibraryGame[] {
  const games = library.filter(({ id, kind }) => kind === 'game' && !shelves.hidden.includes(id));
  if (source === 'next') return games.filter(({ id }) => shelves.next.includes(id));
  if (source === 'installed') return games.filter(({ installed }) => installed);
  if (source === 'unplayed') return games.filter(({ minutesPlayed, lastPlayed }) => minutesPlayed === 0 && !lastPlayed);
  return onShelf(games, source, shelves);
}

/** The ones with enough games for a wheel. */
export function wheelSources(library: LibraryGame[], shelves: Shelves): { source: WheelSource; name: string }[] {
  const all = [
    ...(Object.keys(NAMES) as (keyof typeof NAMES)[]).map((source) => ({ source, name: NAMES[source] })),
    ...shelves.collections.map(({ id, name }) => ({ source: id, name })),
  ];
  return all.filter(({ source }) => from(source, library, shelves).length >= LEAST_ON_WHEEL);
}

/** Some of them, chosen by chance. */
export function fillWheel(source: WheelSource, library: LibraryGame[], shelves: Shelves, chance = Math.random): string[] {
  const left = from(source, library, shelves).map(({ id }) => id);
  const chosen: string[] = [];
  while (left.length && chosen.length < TO_START) chosen.push(...left.splice(Math.floor(chance() * left.length), 1));
  return chosen;
}

/** Any remainder, but never below 0. */
const within = (value: number, size: number) => ((value % size) + size) % size;

/** How far to turn the wheel, in degrees, so that the winner stops under the pointer at the top. `spot` is where in its part, from 0 to 1. */
export function turnTo(now: number, count: number, winner: number, spot: number): number {
  const part = 360 / count;
  // Never so close to an edge that it's hard to tell which game it is.
  const target = (spot - 0.5) * 0.8 * part - winner * part;
  return now + TURNS * 360 + within(target - now, 360);
}

/** The game under the pointer. The first one's middle is at the top to begin with, and the rest go round clockwise. */
export const underPointer = (turned: number, count: number) => Math.round(within(-turned, 360) / (360 / count)) % count;

/** One part of a wheel with a radius of 100, with its middle pointing up. */
export function partShape(count: number): string {
  const half = Math.PI / count;
  const [x, y] = [100 * Math.sin(half), -100 * Math.cos(half)];
  return `M0 0L${-x} ${y}A100 100 0 0 1 ${x} ${y}Z`;
}
