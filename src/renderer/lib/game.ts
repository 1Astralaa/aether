import type { Achievement, PastPlay } from '../../shared/home';
import { dayName, duration } from './home';

const share = ({ progress }: Achievement) => (progress ? progress.done / progress.total : 0);

/** Newest first, then any with no date. */
export function unlockedOnes(achievements: Achievement[]): Achievement[] {
  return achievements.filter(({ unlocked }) => unlocked).toSorted((a, b) => (b.unlockedAt ?? '').localeCompare(a.unlockedAt ?? ''));
}

/** The furthest along first, then the ones most players have. Hidden ones go last. */
export function lockedOnes(achievements: Achievement[]): Achievement[] {
  return achievements
    .filter(({ unlocked }) => !unlocked)
    .toSorted((a, b) => Number(a.hidden) - Number(b.hidden) || share(b) - share(a) || (b.rarity ?? -1) - (a.rarity ?? -1));
}

/** Only 100 when every one is unlocked, so it never looks finished early. */
export function percentUnlocked(unlocked: number, total: number): number {
  return total ? Math.floor((unlocked / total) * 100) : 0;
}

export const count = (n: number) => Math.floor(n).toLocaleString('en-GB');

/** Such as "34% of players", or "0.4% of players" for rare ones. */
export function rarityLine(percent: number): string {
  if (percent < 0.1) return 'Under 0.1% of players';
  return `${percent < 10 ? Number(percent.toFixed(1)) : Math.round(percent)}% of players`;
}

/** Such as "7 h 38 min", or "1,942 h" once minutes stop mattering. */
export function timePlayed(minutes: number): string {
  return minutes < 100 * 60 ? duration(minutes) : `${count(minutes / 60)} h`;
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

export const dayLabel = (iso: string, now: Date) => capital(dayName(iso, now));

export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export const nameList = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

/** How long a game was played for. `open` is whether that is still going on. */
export function playLength({ minutes, finished }: PastPlay, open: boolean): string {
  const time = timePlayed(minutes);
  if (finished) return time;
  // Aether closed or the PC turned off before the game did, so nobody saw the end.
  return open ? `${time} so far` : `At least ${time}`;
}
