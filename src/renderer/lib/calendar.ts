import type { PlayYear } from '../../shared/home';
import { count, timePlayed } from './game';

type Day = PlayYear['days'][number];

const WEEK = 7;

/** What each green stands for, from the lightest. `from` is in minutes. */
export const LEVELS = [
  { from: 1, label: 'Under 1 hour' },
  { from: 60, label: '1 to 2 hours' },
  { from: 120, label: '2 to 4 hours' },
  { from: 240, label: '4 hours or more' },
];

/** How dark a day is: 0 for nothing played, then 1 to 4. */
export const levelOf = (minutes: number) => LEVELS.filter(({ from }) => minutes >= from).length;

/** Midday, so that no time zone can move it to another day. */
const date = (day: string, style: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', style);

/** Such as "Sunday 17 January 2027: 2 hours 5 minutes, mostly Saltwind". */
export function dayLine({ day, minutes, most }: Day): string {
  const name = date(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '');
  return `${name}: ${minutes ? `${timePlayed(minutes)}${most ? `, mostly ${most}` : ''}` : 'nothing'}`;
}

/** The days by weekday, Monday first. The last week can be missing some. */
export const weekdays = (days: Day[]): { day: Day; at: number }[][] => Array.from({ length: WEEK }, (_, weekday) => days.flatMap((day, at) => (at % WEEK === weekday ? [{ day, at }] : [])));

/** Each month's name and the week it starts in. Leaves out one with no room before the next. */
export function months(days: Day[]): { name: string; week: number }[] {
  const starts: { name: string; week: number }[] = [];
  for (let at = 0; at < days.length; at += WEEK) {
    const name = date(days[at]!.day, { month: 'short' });
    if (starts.at(-1)?.name !== name) starts.push({ name, week: at / WEEK });
  }
  const weeks = Math.ceil(days.length / WEEK);
  return starts.filter(({ week }, at) => (starts[at + 1]?.week ?? weeks) - week >= 2);
}

/** Which day the keyboard goes to next, or null if the key does nothing here. */
export function nextDay(key: string, now: number, length: number): number | null {
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  const by = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -WEEK, ArrowRight: WEEK }[key];
  if (by === undefined) return null;
  const next = now + by;
  return next >= 0 && next < length ? next : now;
}

/** Such as "22 hours 15 minutes on 9 days in the last year." */
export function yearNote({ days, since }: PlayYear): string {
  const played = days.filter(({ minutes }) => minutes);
  const total = played.reduce((sum, { minutes }) => sum + minutes, 0);
  const lines = [played.length ? `${timePlayed(total)} on ${count(played.length)} ${played.length === 1 ? 'day' : 'days'} in the last year, timed while Aether was open.` : 'Nothing timed yet. Days fill in as you play while Aether is open.'];
  if (since) lines.push(`Aether started timing your games on ${date(since, { day: 'numeric', month: 'long', year: 'numeric' })}, so days before that are empty.`);
  return lines.join(' ');
}
