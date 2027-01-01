import { STORE_NAMES, type Guessing, type LibraryGame } from '../../shared/home';
import { nameList } from './game';
import { playedLine } from './home';

export const MOST_GUESSES = 6;
/** With fewer there is nothing to puzzle over. */
export const LEAST_TO_GUESS = 5;

/** How blurred the cover is, in pixels, after each wrong guess. */
const BLUR = [30, 23, 17, 12, 8, 5];

/** Games with a cover from a store. One the owner added can share its picture with others. */
export const canBeGuessed = ({ kind, cover, stores }: LibraryGame) => kind === 'game' && cover !== null && stores.some((store) => store !== 'own');

/** Such as 2027-01-01, by this PC's clock. */
export const dayOf = (when: Date) => when.toLocaleDateString('sv-SE');

const dayBefore = (day: string) => {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return dayOf(new Date(year, month - 1, date - 1));
};

/** The same number each time for the same words, and very different for others. */
function scramble(words: string): number {
  let sum = 2166136261;
  for (let at = 0; at < words.length; at++) sum = Math.imul(sum ^ words.charCodeAt(at), 16777619);
  sum = Math.imul(sum ^ (sum >>> 15), 2246822507);
  sum = Math.imul(sum ^ (sum >>> 13), 3266489909);
  return (sum ^ (sum >>> 16)) >>> 0;
}

/** The day's puzzle: the one being played, or a new one. Null if there are too few games. */
export function puzzleFor(day: string, saved: Guessing | null, games: LibraryGame[]): Guessing | null {
  // Once it's over it stays over, even if its game has left the library.
  if (saved?.day === day && (saved.state !== 'playing' || games.some(({ id }) => id === saved.game))) return saved;
  const choices = games.filter(({ id }) => id !== saved?.game);
  if (games.length < LEAST_TO_GUESS || !choices.length) return null;
  const first = choices.map(({ id }) => ({ id, order: scramble(`${day} ${id}`) })).reduce((a, b) => (b.order < a.order ? b : a));
  const going = saved !== null && saved.solved === dayBefore(day);
  return { day, game: first.id, guesses: [], state: 'playing', streak: going ? saved.streak : 0, best: saved?.best ?? 0, solved: saved?.solved ?? null };
}

/** After guessing a game. Two cards can have the same name, and either is right. */
export function guessed(puzzle: Guessing, guess: LibraryGame, answer: LibraryGame): Guessing {
  if (puzzle.state !== 'playing' || puzzle.guesses.includes(guess.id)) return puzzle;
  const guesses = [...puzzle.guesses, guess.id];
  if (guess.id === answer.id || guess.name === answer.name) {
    const streak = puzzle.streak + 1;
    return { ...puzzle, guesses, state: 'solved', streak, best: Math.max(puzzle.best, streak), solved: puzzle.day };
  }
  return guesses.length < MOST_GUESSES ? { ...puzzle, guesses } : { ...puzzle, guesses, state: 'missed', streak: 0 };
}

export const givenUp = (puzzle: Guessing): Guessing => ({ ...puzzle, state: 'missed', streak: 0 });

export const blurOf = ({ state, guesses }: Guessing) => (state === 'playing' ? BLUR[guesses.length]! : 0);

/** One more after the second, third and fourth wrong guess. */
export function hints({ guesses }: Guessing, answer: LibraryGame, now: Date): string[] {
  const all = [
    `It’s on ${nameList(answer.stores.filter((store) => store !== 'own').map((store) => STORE_NAMES[store]))}.`,
    `How much you’ve played it: ${playedLine(answer, now)}.`,
    `It starts with “${[...answer.name][0]}”.`,
  ];
  return all.slice(0, Math.max(0, guesses.length - 1));
}

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

/** What to say once it's over. */
export function resultLine({ state, guesses, streak, best }: Guessing): string {
  if (state !== 'solved') return 'There’s a new one tomorrow.';
  const tries = guesses.length === 1 ? 'On your first guess!' : `In ${guesses.length} guesses.`;
  return `${tries} ${days(streak)} in a row${best > streak ? `, and your best is ${days(best)}` : ''}.`;
}
