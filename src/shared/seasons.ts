import { themeInUse, type ThemeChoice, type ThemeKind } from './themes.js';

/** A time of year when Aether changes its colours and loading screen by itself. */
export interface Season {
  /** Its colours are in themes.css under this name, and under this with "-light" for someone who uses a light theme. */
  id: 'new-year';
  name: string;
  /** When it's on, in words, for Settings. */
  when: string;
  /** Its first and last day, for the one that starts in this year. */
  days: (year: number) => [first: Date, last: Date];
  /** What the loading screen says. */
  greeting: (today: Date) => string;
}

/** The same days as in src-tauri/core/src/themes.rs, which colours the window's own bar. */
export const SEASONS: Season[] = [
  {
    id: 'new-year',
    name: 'New Year',
    when: 'on 31 December and 1 January',
    days: (year) => [new Date(year, 11, 31), new Date(year + 1, 0, 1)],
    greeting: (today) => (today.getMonth() === 11 ? 'Happy New Year’s Eve' : 'Happy New Year'),
  },
];

const dayAfter = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);

/** What is on now, by the PC's clock, and the day it's over. */
export function seasonOn(now: Date): { season: Season; over: Date } | null {
  for (const season of SEASONS) {
    // One that began last year may still be on.
    for (const year of [now.getFullYear() - 1, now.getFullYear()]) {
      const [first, last] = season.days(year);
      const over = dayAfter(last);
      if (now >= first && now < over) return { season, over };
    }
  }
  return null;
}

/** The choices that decide how Aether looks. */
export interface Look {
  theme: ThemeChoice;
  /** Missing in the older version, which has no seasons. */
  seasonal?: boolean;
}

/** The theme to show now. High contrast always stays, because someone may need it to read. */
export function themeToday({ theme, seasonal }: Look, windowsIsDark: boolean, now: Date): { id: string; name: string; kind: ThemeKind } {
  const own = themeInUse(theme, windowsIsDark);
  const season = seasonal ? seasonOn(now)?.season : undefined;
  if (!season || own.id === 'high-contrast') return own;
  return { id: own.kind === 'dark' ? season.id : `${season.id}-light`, name: season.name, kind: own.kind };
}
