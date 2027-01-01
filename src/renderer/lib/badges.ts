import type { Badge, Badges } from '../../shared/home';
import { count, dayLabel } from './game';

export type BadgePicture = 'flame' | 'compass' | 'clock' | 'heart' | 'star' | 'crown' | 'bag' | 'sun' | 'moon';

/** By the ids in src-tauri/core/src/badges.rs. A test checks that each has one. */
export const BADGES: Record<string, { name: string; how: string; picture: BadgePicture; unit: string }> = {
  'days-3': { name: 'On a roll', how: 'Play 3 days in a row', picture: 'flame', unit: 'days' },
  'days-7': { name: 'Full week', how: 'Play 7 days in a row', picture: 'flame', unit: 'days' },
  'days-30': { name: 'Month of play', how: 'Play 30 days in a row', picture: 'flame', unit: 'days' },
  'games-10': { name: 'Curious', how: 'Try 10 games', picture: 'compass', unit: 'games' },
  'games-25': { name: 'Explorer', how: 'Try 25 games', picture: 'compass', unit: 'games' },
  'games-50': { name: 'Seen it all', how: 'Try 50 games', picture: 'compass', unit: 'games' },
  'hours-100': { name: 'Settled in', how: 'Play for 100 hours in all', picture: 'clock', unit: 'hours' },
  'hours-500': { name: 'Old hand', how: 'Play for 500 hours in all', picture: 'clock', unit: 'hours' },
  'hours-1000': { name: 'Living legend', how: 'Play for 1,000 hours in all', picture: 'clock', unit: 'hours' },
  'one-game-100': { name: 'True love', how: 'Play one game for 100 hours', picture: 'heart', unit: 'hours' },
  'unlocked-50': { name: 'Achiever', how: 'Unlock 50 achievements', picture: 'star', unit: 'achievements' },
  'unlocked-250': { name: 'High achiever', how: 'Unlock 250 achievements', picture: 'star', unit: 'achievements' },
  'finished-1': { name: 'Nothing left', how: 'Unlock every achievement in a game', picture: 'crown', unit: 'games' },
  'finished-5': { name: 'Perfectionist', how: 'Unlock every achievement in 5 games', picture: 'crown', unit: 'games' },
  'stores-3': { name: 'Well travelled', how: 'Have games from 3 stores', picture: 'bag', unit: 'stores' },
  early: { name: 'Early bird', how: 'Play for an hour between 5:00 and 8:00', picture: 'sun', unit: 'minutes' },
  late: { name: 'Night owl', how: 'Play for an hour between midnight and 5:00', picture: 'moon', unit: 'minutes' },
};

/** When it was earned, or how far there is to go. */
export function badgeLine({ id, done, goal, earned }: Badge, now: Date): string {
  if (earned) return `Earned ${dayLabel(earned, now).replace(/^(Today|Yesterday)/, (word) => word.toLowerCase())}`;
  return `${count(done)} of ${count(goal)} ${BADGES[id]!.unit}`;
}

/** Such as "4 of 17 earned". */
export const badgesLine = ({ all }: Badges) => `${all.filter(({ earned }) => earned).length} of ${all.length} earned. They’re only in Aether, and once you earn one you keep it.`;

/** What to say when some have just been earned, or null if none have. */
export function freshLine({ fresh }: Badges): string | null {
  const names = fresh.flatMap((id) => BADGES[id]?.name ?? []);
  if (!names.length) return null;
  return names.length === 1 ? `You earned a badge: ${names[0]}. It’s on your profile.` : `You earned ${names.length} badges. They’re on your profile.`;
}
