import { expect, it } from 'vitest';
import { dayLine, levelOf, months, nextDay, weekdays, yearNote } from '../src/renderer/lib/calendar';
import type { PlayYear } from '../src/shared/home';

/** From Monday 5 January 2026 to Wednesday 6 January 2027. */
const days: PlayYear['days'] = Array.from({ length: 52 * 7 + 3 }, (_, at) => ({ day: new Date(Date.UTC(2026, 0, 5 + at)).toISOString().slice(0, 10), minutes: 0, most: null }));

it('gets darker the more that was played', () => {
  expect([0, 1, 59, 60, 119, 120, 239, 240, 1440].map(levelOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

it('says what a day was', () => {
  expect(dayLine({ day: '2027-01-17', minutes: 125, most: 'Saltwind' })).toBe('Sunday 17 January 2027: 2 h 5 min, mostly Saltwind');
  expect(dayLine({ day: '2027-01-17', minutes: 0, most: null })).toBe('Sunday 17 January 2027: nothing');
});

it('has a row for each weekday, with this week unfinished', () => {
  const rows = weekdays(days);
  expect(rows.map((row) => row.length)).toEqual([53, 53, 53, 52, 52, 52, 52]);
  expect([rows[0]![0]!.day.day, rows[2]!.at(-1)!.day.day]).toEqual(['2026-01-05', '2027-01-06']);
});

it('names each month over its first week, unless there is no room', () => {
  const named = months(days);
  expect(named.map(({ name }) => name)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'].map((name) => expect.stringContaining(name.slice(0, 3))));
  expect(named[1]!.week).toBe(4);
});

it('moves by day and by week, and stops at the ends', () => {
  const end = days.length - 1;
  expect(nextDay('ArrowUp', 10, days.length)).toBe(9);
  expect(nextDay('ArrowRight', 10, days.length)).toBe(17);
  expect(nextDay('ArrowLeft', 3, days.length)).toBe(3);
  expect(nextDay('ArrowDown', end, days.length)).toBe(end);
  expect([nextDay('Home', 10, days.length), nextDay('End', 10, days.length), nextDay('a', 10, days.length)]).toEqual([0, end, null]);
});

it('adds the year up, and says when timing began', () => {
  expect(yearNote({ days, since: '2026-12-24' })).toBe('Nothing timed yet. Days fill in as you play while Aether is open. Aether started timing your games on 24 December 2026, so days before that are empty.');
  const played = days.map((day, at) => (at === 3 ? { ...day, minutes: 90 } : day));
  expect(yearNote({ days: played, since: null })).toBe('1 h 30 min on 1 day in the last year, timed while Aether was open.');
});
