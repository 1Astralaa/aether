import { sortGames } from './library';
import { onlyTimed } from './timed';
import type { LibraryGame, RunningGame, StoreGame, StorePrice } from '../../shared/home';

const ROW_LIMIT = 10;
const DAY = 24 * 60 * 60 * 1000;

/** `name` is the one on the owner's profile, if they gave one. */
export function greeting(now: Date, name: string | null = null): string {
  const hour = now.getHours();
  const words = hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${words}, ${name}` : words;
}

/** Whole calendar days between two moments, so 23:59 to 00:01 counts as one. */
function daysBetween(then: Date, now: Date): number {
  const start = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((start(now) - start(then)) / DAY);
}

export function dayName(iso: string, now: Date): string {
  const then = new Date(iso);
  const days = daysBetween(then, now);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return then.toLocaleDateString('en-GB', { weekday: 'long' });
  const sameYear = then.getFullYear() === now.getFullYear();
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function duration(minutes: number): string {
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function playedLine(game: LibraryGame, now: Date): string {
  if (game.minutesPlayed === null) {
    if (game.lastPlayed) return `Last played ${dayName(game.lastPlayed, now)}`;
    return 'No playtime recorded';
  }
  if (!game.minutesPlayed && !game.lastPlayed) return 'Not played yet';
  const hours = Math.floor(game.minutesPlayed / 60);
  const time = hours ? `${hours.toLocaleString('en-GB')} ${hours === 1 ? 'hour' : 'hours'}` : duration(game.minutesPlayed);
  // Steam didn't always keep dates, so an old game can have time but no day.
  const total = onlyTimed(game) ? `${time} timed` : time;
  return game.lastPlayed ? `${total}, ${dayName(game.lastPlayed, now)}` : total;
}

/** The game to show at the top of Home: the one that is open, or else the one played last. */
export function lastGame(library: LibraryGame[], running: RunningGame[]): LibraryGame | undefined {
  const games = library.filter((game) => game.kind === 'game');
  const open = running.flatMap(({ id }) => games.find((game) => game.id === id) ?? []);
  return open[0] ?? sortGames(games.filter((game) => game.lastPlayed), 'recent')[0];
}

/** The line under the greeting. `named` is whether Home already shows which game was played last. */
export function weekLine(library: LibraryGame[], now: Date, named = false): string {
  const games = library.filter((game) => game.kind === 'game');
  if (!games.length) return 'Your games will appear here.';
  if (games.every((game) => game.minutesThisWeek === null)) {
    const [latest] = sortGames(games, 'recent');
    if (named && latest?.lastPlayed) return 'Pick up where you left off.';
    return latest?.lastPlayed ? `You last played ${latest.name} ${dayName(latest.lastPlayed, now)}.` : 'Pick something to play.';
  }
  const week = games.flatMap(({ name, minutesThisWeek }) => (minutesThisWeek ? [{ name, minutesThisWeek }] : []));
  const [most] = week.toSorted((a, b) => b.minutesThisWeek - a.minutesThisWeek);
  if (!most) return 'You haven’t played anything in the last 7 days.';
  const total = duration(week.reduce((sum, game) => sum + game.minutesThisWeek, 0));
  return week.length === 1
    ? `You’ve played ${most.name} for ${total} in the last 7 days.`
    : `You’ve played for ${total} in the last 7 days, mostly ${most.name}.`;
}

/** Installed games, last played first, then any not played yet by name. */
export function libraryRow(library: LibraryGame[]): LibraryGame[] {
  return sortGames(library.filter((game) => game.installed && game.kind === 'game'), 'recent').slice(0, ROW_LIMIT);
}

/** The games with the most time recorded, whether they are installed or not. */
export function mostPlayedRow(library: LibraryGame[]): LibraryGame[] {
  return sortGames(library.filter((game) => game.kind === 'game' && game.minutesPlayed), 'most').slice(0, ROW_LIMIT);
}

/** Installed ones first. Leaves out games whose store has no record, because they may have been played. */
export function unplayedRow(library: LibraryGame[]): LibraryGame[] {
  const unplayed = sortGames(library.filter((game) => game.kind === 'game' && game.minutesPlayed === 0 && !game.lastPlayed), 'name');
  return [...unplayed.filter((game) => game.installed), ...unplayed.filter((game) => !game.installed)].slice(0, ROW_LIMIT);
}

/** Games and apps, whether they are installed or not. */
export function favouritesRow(library: LibraryGame[], favourites: string[]): LibraryGame[] {
  return sortGames(library.filter((game) => favourites.includes(game.id)), 'recent').slice(0, ROW_LIMIT);
}

/** How long a game counts as new. */
const NEW_FOR = 30 * DAY;

/** Games the owner got in the last 30 days, the newest first. */
export function newRow(library: LibraryGame[], now: Date): LibraryGame[] {
  const since = now.getTime() - NEW_FOR;
  const when = (game: LibraryGame) => (game.added ? Date.parse(game.added) : 0);
  return sortGames(library.filter((game) => game.kind === 'game' && when(game) > since), 'name').toSorted((a, b) => when(b) - when(a)).slice(0, ROW_LIMIT);
}

/** Games and apps the owner pinned, in the order they did. */
export function pinnedRow(library: LibraryGame[], pinned: string[]): LibraryGame[] {
  return pinned.flatMap((id) => library.find((game) => game.id === id) ?? []);
}

export function appsRow(library: LibraryGame[]): LibraryGame[] {
  return sortGames(library.filter((game) => game.kind === 'app' && game.installed), 'recent').slice(0, ROW_LIMIT);
}

/** Games with a price that aren't already in the library. */
export function storeRow(games: StoreGame[]): StoreGame[] {
  return games.filter((game) => !game.ownedOn.length && game.prices.length > 0).slice(0, ROW_LIMIT);
}

export function cheapest(prices: StorePrice[]): StorePrice | undefined {
  return prices.toSorted((a, b) => a.pence - b.pence)[0];
}

export function money(pence: number): string {
  if (pence === 0) return 'Free';
  return (pence / 100).toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
}

export function checkedLine(iso: string, now: Date): string {
  return `Prices checked ${timeLine(iso, now)}`;
}

/** Such as "today at 21:40". */
export function timeLine(iso: string, now: Date): string {
  const time = new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${dayName(iso, now)} at ${time}`;
}
