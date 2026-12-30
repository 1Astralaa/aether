import { STORE_NAMES, type Recap, type StoreId } from '../../shared/home';
import { timePlayed } from './game';

export const STAGES = ['start', 'total', 'games', 'top', 'stores', 'months', 'longest', 'achievements', 'summary'] as const;
export type Stage = (typeof STAGES)[number];

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const isYear = (id: string) => !id.includes('-');

/** Every date here is only a day, so the time zone must not move it. */
const day = (date: string, format: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { ...format, timeZone: 'UTC' });

/** Such as "January 2027", or "2027". */
export const recapTitle = (id: string) => (isYear(id) ? id : day(`${id}-01`, { month: 'long', year: 'numeric' }));

/** What its button in the top bar says, such as "January recap". */
export const recapButton = (id: string) => `${isYear(id) ? id : day(`${id}-01`, { month: 'long' })} recap`;

export const monthName = (month: number, length: 'long' | 'short' = 'long') => day(`2027-${String(month + 1).padStart(2, '0')}-01`, { month: length });

/** The stages that have something to say. */
export function stagesOf(recap: Recap): Stage[] {
  const has: Record<Stage, boolean> = {
    start: true,
    total: true,
    // One game has the next stage to itself.
    games: recap.games.length > 1,
    top: recap.games.length > 0,
    stores: recap.stores.length > 0,
    months: recap.months.filter((minutes) => minutes > 0).length > 1,
    longest: recap.longest !== null,
    achievements: recap.achievements !== null,
    summary: true,
  };
  return STAGES.filter((stage) => has[stage]);
}

/** The month with the most play. The first one if there are two. */
export const busiestMonth = (months: number[]) => months.indexOf(Math.max(...months));

export const storeName = (store: StoreId | null) => (store ? STORE_NAMES[store] : 'Not known');

const some = (count: number, thing: string) => `${count.toLocaleString('en-GB')} ${thing}${count === 1 ? '' : 's'}`;

export function totalLine({ days, gameCount }: Recap): string {
  const games = some(gameCount, 'game');
  return days ? `On ${some(days, 'day')}, across ${games}.` : `Across ${games}.`;
}

/** Steam is the only store that keeps a total Aether can compare with. */
export const missedLine = ({ missedMinutes }: Recap) => (missedMinutes ? `${timePlayed(missedMinutes)} of it was while Aether was closed. Steam kept the time, but not the days.` : null);

/** How much of all the play one game was, in words. Never says more than is true. */
export function shareLine(minutes: number, total: number): string {
  const share = minutes / total;
  if (share === 1) return 'It’s the only game you played.';
  if (share > 0.52) return 'That’s more than half of everything you played.';
  if (share >= 0.48) return 'That’s about half of everything you played.';
  return `That’s ${Math.max(1, Math.round(share * 100))}% of everything you played.`;
}

export const sessionsLine = (sessions: number) => (sessions ? ` over ${some(sessions, 'session')}` : '');

export function longestLine({ longest, busiestWeekday }: Recap): string {
  if (!longest) return '';
  const weekday = day(longest.day, { weekday: 'long' });
  const busiest = busiestWeekday === null ? null : WEEKDAYS[busiestWeekday];
  const start = `${longest.game}, on ${weekday} ${day(longest.day, { day: 'numeric', month: 'long' })}.`;
  if (!busiest) return start;
  return `${start} ${busiest === weekday ? `${busiest} was your busiest day of the week too.` : `Your busiest day of the week was ${busiest}.`}`;
}

export function achievementsLine({ achievements }: Recap): string {
  if (!achievements) return '';
  const { games, rarest } = achievements;
  const share = rarest && (rarest.rarity < 0.1 ? 'under 0.1%' : `${rarest.rarity < 10 ? Number(rarest.rarity.toFixed(1)) : Math.round(rarest.rarity)}%`);
  return `In ${some(games, 'game')}.${rarest ? ` The rarest was “${rarest.name}” in ${rarest.game}, which ${share} of players have.` : ''}`;
}

export const achievementsTitle = (count: number) => some(count, 'achievement');

export function startLine({ id, soFar }: Recap): string {
  if (soFar) return 'So far. The last days are added as you play.';
  return isYear(id) ? 'From the first of January to the last of December.' : 'From the first day to the last.';
}

/** Where to find it again. `open` is whether it's still in the top bar. */
export const againLine = ({ closes }: Recap, open: boolean) =>
  open ? `You can open this from the top bar until ${day(closes, { day: 'numeric', month: 'long' })}. After that, it’s in your Library.` : 'You can open this again from your Library.';
