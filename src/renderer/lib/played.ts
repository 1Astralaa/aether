import type { JustPlayed } from '../../shared/home';
import { clockTime } from './game';
import type { Act } from './mascot';

/** How long a session has to be to count as a marathon, in minutes. Discord has these too, but doesn't say how long its own are. */
const MARATHON = 3 * 60;

export const isMarathon = ({ minutes }: JustPlayed) => minutes >= MARATHON;

/** What Nimbus does on the card, and what he says. */
export function greetingAfter(played: JustPlayed): { act: Act; says: string } {
  if (isMarathon(played)) return { act: 'star', says: `What a marathon! ${Math.floor(played.minutes / 60)} hours in one go.` };
  if (played.achievements?.length) return { act: 'dance', says: played.achievements.length === 1 ? 'You unlocked something!' : 'Look what you unlocked!' };
  return { act: 'wave', says: 'Welcome back!' };
}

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
