import type { JustPlayed } from '../../shared/home';
import { clockTime } from './game';

/** Such as "3 achievements unlocked". Empty if the game has none, and then the card leaves them out. */
export function unlockedLine({ achievements, problem }: JustPlayed): string {
  if (problem) return problem;
  if (!achievements) return '';
  const { length } = achievements;
  return length ? `${length} ${length === 1 ? 'achievement' : 'achievements'} unlocked` : 'No new achievements this time.';
}

/** Such as "From 19:02 to 21:16". */
export const playedWhen = ({ started, ended }: JustPlayed) => `From ${clockTime(started)} to ${clockTime(ended)}`;

/** Whether two answers are about the same time it was played. */
export const samePlay = (a: JustPlayed | null, b: JustPlayed | null) => a?.game === b?.game && a?.ended === b?.ended;
