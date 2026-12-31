import type { LibraryGame, PlayDays, StoreId } from '../../shared/home';
import { nameList, timePlayed } from './game';
import { copyName } from './own';

const names = (stores: StoreId[]) => nameList(stores.map((id) => copyName(id)));

/** Whether Aether timed all the play it knows of, because no store gives a total. */
export const onlyTimed = ({ minutesPlayed, minutesTimed = 0 }: LibraryGame): boolean => minutesTimed > 0 && minutesTimed === minutesPlayed;

/** The game with what Aether has timed up to now, for while it's open. */
export function upToDate(game: LibraryGame, days: PlayDays | null): LibraryGame {
  const { minutesPlayed, minutesTimed = 0 } = game;
  if (!days || !game.timedStores?.length || days.minutesTimed <= minutesTimed) return game;
  return { ...game, minutesPlayed: (minutesPlayed ?? 0) - minutesTimed + days.minutesTimed, minutesTimed: days.minutesTimed };
}

/** Such as "28 December", or with the year if it isn't this one. Midday, so that no time zone can move it. */
export function dateOf(day: string, now: Date): string {
  const date = new Date(`${day}T12:00:00`);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** Where a game's total comes from. `people` are the accounts it adds up, if there is more than one. */
export function totalNote(game: LibraryGame, people: string[], since: string | null, now: Date): string {
  const { minutesPlayed, minutesTimed = 0, timedStores = [], stores, kind } = game;
  if (minutesPlayed === null) return kind === 'game' && timedStores.length ? 'Aether times it when you play' : '';
  if (onlyTimed(game)) return `Timed by Aether${since ? ` since ${dateOf(since, now)}` : ''}`;
  const from = `In total, from ${people.length > 1 ? nameList(people) : names(stores.filter((id) => !timedStores.includes(id)))}`;
  return minutesTimed ? `${from}, plus ${timePlayed(minutesTimed)} on ${names(timedStores)} timed by Aether` : from;
}

/** What the 14 days do and don't include, so that they never claim to be more than they are. `shared` is whether more than one account has it. */
export function daysNote({ since, missedMinutes, days }: PlayDays, { minutesTimed, timedStores = [] }: LibraryGame, shared: boolean, now: Date): string {
  const lines = [shared ? 'Timed while Aether was open, whichever account was playing.' : 'Timed while Aether was open.'];
  if (since && since > days[0]!.day) lines.push(`Aether started timing your games on ${dateOf(since, now)}, so the days before that are empty.`);
  // Steam is the only store that gives a total to compare with.
  lines.push(missedMinutes ? `Steam also counted ${timePlayed(missedMinutes)} while Aether was closed, but it doesn’t say which days.` : 'Time you played while it was closed can be missing.');
  // Nothing but Aether counts a file the owner added.
  const others = timedStores.filter((id) => id !== 'own');
  if (minutesTimed && others.length) lines.push(`${names(others)} may have counted more, but Aether can’t read that.`);
  return lines.join(' ');
}

/**
 * How long a game has been played lately, while it's open, or null if nobody knows. Steam only adds a play to its times once the
 * game closes, so a first play would show nothing without what Aether has timed. Aether's own times are everyone's together, so
 * they only stand in for one account's as today's.
 */
export function recentPlay({ minutesTwoWeeks }: LibraryGame, days: PlayDays | null, account: string | null): { label: string; minutes: number } | null {
  const minutes = account === null ? Math.max(minutesTwoWeeks ?? 0, days?.minutes ?? 0) : (minutesTwoWeeks ?? 0);
  if (minutes) return { label: 'Last 14 days', minutes };
  const today = days?.days.at(-1)?.minutes;
  return today ? { label: 'Today', minutes: today } : null;
}
