import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { seasonLine } from '../src/renderer/lib/settings';
import { easterSunday, seasonOn, SEASONS, themeToday } from '../src/shared/seasons';
import { DEFAULT_THEME, type ThemeId } from '../src/shared/themes';

const EVE = new Date(2026, 11, 31, 12);
const on = (...at: [number, number, number, number?, number?]) => seasonOn(new Date(...at))?.season.id;
const using = (theme: ThemeId, seasonal: boolean | undefined, now = EVE) => themeToday({ theme: { ...DEFAULT_THEME, theme }, seasonal }, true, now).id;

it('is New Year from the start of 31 December to the end of 1 January', () => {
  expect([on(2026, 11, 30, 23, 59), on(2026, 11, 31), on(2027, 0, 1, 23, 59), on(2027, 0, 2), on(2027, 6, 1)]).toEqual(['christmas', 'new-year', 'new-year', undefined, undefined]);
});

it('knows the first and last day of the others', () => {
  const edges = [
    ['valentines', [2027, 1, 14], [2027, 1, 14]],
    ['easter', [2027, 2, 26], [2027, 2, 29]],
    ['easter', [2028, 3, 14], [2028, 3, 17]],
    ['halloween', [2027, 9, 1], [2027, 9, 31]],
    ['christmas', [2027, 11, 1], [2027, 11, 30]],
  ] as const;
  for (const [id, [year, month, first], [, lastMonth, last]] of edges) {
    expect([on(year, month, first), on(year, lastMonth, last, 23, 59)], id).toEqual([id, id]);
    expect([on(year, month, first - 1, 23, 59), on(year, lastMonth, last + 1)], id).toEqual([undefined, id === 'christmas' ? 'new-year' : undefined]);
  }
});

it('works out Easter Sunday', () => {
  const found = [2024, 2025, 2026, 2027, 2028, 2038].map((year) => easterSunday(year)).map((day) => `${day.getDate()}/${day.getMonth() + 1}`);
  expect(found).toEqual(['31/3', '20/4', '5/4', '28/3', '16/4', '25/4']);
});

it('says when the owner’s own theme comes back', () => {
  expect(seasonLine(seasonOn(EVE)!.over, 'Plum')).toBe('Plum comes back on 2 January.');
  // Christmas goes straight into New Year.
  expect(seasonLine(seasonOn(new Date(2026, 11, 25))!.over, 'Plum')).toBe('Plum comes back on 2 January.');
});

it('greets the right day', () => {
  expect([EVE, new Date(2027, 0, 1)].map((day) => seasonOn(day)!.season.greeting(day))).toEqual(['Happy New Year’s Eve', 'Happy New Year']);
});

describe('themeToday', () => {
  it('goes by whether the owner’s theme is dark or light', () => expect([using('ocean', true), using('rose', true)]).toEqual(['new-year', 'new-year-light']));
  it('leaves High contrast alone', () => expect(using('high-contrast', true)).toBe('high-contrast'));
  it('does nothing when turned off, or in the older version', () => expect([using('ocean', false), using('ocean', undefined)]).toEqual(['ocean', 'ocean']));
  it('gives the owner’s theme back afterwards', () => expect(using('ocean', true, new Date(2027, 0, 2))).toBe('ocean'));
});

/** How different two colours are in brightness, from 1 to 21. */
function contrast(one: string, two: string): number {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [dark, bright] = [light(one), light(two)].toSorted((a, b) => a - b);
  return (bright! + 0.05) / (dark! + 0.05);
}

it.each(SEASONS.flatMap(({ id }) => [id, `${id}-light`]))('keeps words easy to read in %s', (id) => {
  const rule = readFileSync('src/renderer/styles/themes.css', 'utf8').split('\n').find((line) => line.startsWith(`[data-theme="${id}"]`))!;
  const colour = (name: string) => rule.match(new RegExp(`--${name}: (#\\w{6});`))![1]!;
  for (const [words, behind] of [['ink', 'bg'], ['ink', 'panel'], ['mute', 'bg'], ['mute', 'panel'], ['onpri', 'pri']] as const) {
    expect(contrast(colour(words), colour(behind)), `${words} on ${behind}`).toBeGreaterThanOrEqual(4.5);
  }
});
