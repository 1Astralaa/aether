import { themeInUse, type OwnColours, type ThemeChoice, type ThemeKind } from './themes.js';

/** A time of year when Aether changes its colours and loading screen by itself. */
export interface Season {
  /** Its colours are in themes.css under this name, and under this with "-light" for someone who uses a light theme. */
  id: 'valentines' | 'easter' | 'halloween' | 'christmas' | 'new-year';
  name: string;
  /** Its first and last day, for the one that starts in this year. */
  days: (year: number) => [first: Date, last: Date];
  /** What the loading screen says. */
  greeting: (today: Date) => string;
}

const plusDays = (day: Date, days: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);

/** Easter Sunday, worked out as the Gregorian calendar does it. */
export function easterSunday(year: number): Date {
  const whole = Math.floor;
  const [moon, century, rest] = [year % 19, whole(year / 100), year % 100];
  const full = (19 * moon + century - whole(century / 4) - whole((century - whole((century + 8) / 25) + 1) / 3) + 15) % 30;
  const week = (32 + 2 * (century % 4) + 2 * whole(rest / 4) - full - (rest % 4)) % 7;
  const late = whole((moon + 11 * full + 22 * week) / 451);
  const days = full + week - 7 * late + 114;
  return new Date(year, whole(days / 31) - 1, (days % 31) + 1);
}

/** The same days as in src-tauri/core/src/themes.rs, which colours the window's own bar. */
export const SEASONS: Season[] = [
  {
    id: 'valentines',
    name: 'Valentine’s Day',
    days: (year) => [new Date(year, 1, 14), new Date(year, 1, 14)],
    greeting: () => 'Happy Valentine’s Day',
  },
  {
    id: 'easter',
    name: 'Easter',
    // Good Friday to Easter Monday.
    days: (year) => [plusDays(easterSunday(year), -2), plusDays(easterSunday(year), 1)],
    greeting: () => 'Happy Easter',
  },
  {
    id: 'halloween',
    name: 'Halloween',
    days: (year) => [new Date(year, 9, 1), new Date(year, 9, 31)],
    greeting: (today) => (today.getDate() === 31 ? 'Happy Halloween' : 'It’s spooky season'),
  },
  {
    id: 'christmas',
    name: 'Christmas',
    // New Year takes over the day after.
    days: (year) => [new Date(year, 11, 1), new Date(year, 11, 30)],
    greeting: () => 'Merry Christmas',
  },
  {
    id: 'new-year',
    name: 'New Year',
    days: (year) => [new Date(year, 11, 31), new Date(year + 1, 0, 1)],
    greeting: (today) => (today.getMonth() === 11 ? 'Happy New Year’s Eve' : 'Happy New Year'),
  },
];

/** What is on now, by the PC's clock, and the day the owner's own theme comes back. */
export function seasonOn(now: Date): { season: Season; over: Date } | null {
  for (const season of SEASONS) {
    // One that began last year may still be on.
    for (const year of [now.getFullYear() - 1, now.getFullYear()]) {
      const [first, last] = season.days(year);
      const over = plusDays(last, 1);
      if (now >= first && now < over) return { season, over: seasonOn(over)?.over ?? over };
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
export function themeToday({ theme, seasonal }: Look, windowsIsDark: boolean, now: Date): { id: string; name: string; kind: ThemeKind; own?: OwnColours } {
  const own = themeInUse(theme, windowsIsDark);
  const season = seasonal ? seasonOn(now)?.season : undefined;
  if (!season || own.id === 'high-contrast') return own;
  return { id: own.kind === 'dark' ? season.id : `${season.id}-light`, name: season.name, kind: own.kind };
}
