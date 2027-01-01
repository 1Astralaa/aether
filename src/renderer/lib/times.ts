import type { DayParts, PlayDays } from '../../shared/home';

/** The same hours as in src-tauri/core/src/recaps.rs. */
export const DAY_PARTS: { part: keyof DayParts; name: string; hours: string; mostly: string }[] = [
  { part: 'morning', name: 'Morning', hours: '5:00 to 12:00', mostly: 'in the morning' },
  { part: 'afternoon', name: 'Afternoon', hours: '12:00 to 18:00', mostly: 'in the afternoon' },
  { part: 'evening', name: 'Evening', hours: '18:00 to 23:00', mostly: 'in the evening' },
  { part: 'night', name: 'Night', hours: '23:00 to 5:00', mostly: 'at night' },
];

/** Less than this, or fewer times, says more about one day than about a habit. */
const ENOUGH_MINUTES = 60;
const ENOUGH_PLAYS = 3;

/** When a game is mostly played. Null if Aether hasn't timed it for long enough to say. */
export function favouriteTime({ times, history }: Pick<PlayDays, 'times' | 'history'>): { name: string; line: string } | null {
  if (history.length < ENOUGH_PLAYS) return null;
  const all = DAY_PARTS.reduce((sum, { part }) => sum + times[part], 0);
  if (all < ENOUGH_MINUTES) return null;
  const top = DAY_PARTS.reduce((most, one) => (times[one.part] > times[most.part] ? one : most));
  const share = Math.round((times[top.part] / all) * 100);
  return { name: top.name, line: share > 50 ? `You mostly play this ${top.mostly}.` : `You play this at all sorts of times, but most often ${top.mostly}.` };
}
