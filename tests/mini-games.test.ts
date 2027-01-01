import { describe, expect, it } from 'vitest';
import { blurOf, canBeGuessed, givenUp, guessed, hints, puzzleFor, resultLine } from '../src/renderer/lib/guess';
import { pressSound } from '../src/renderer/lib/menu-sound';
import { placeBeside } from '../src/renderer/lib/ordered';
import { fillWheel, turnTo, underPointer, wheelSources } from '../src/renderer/lib/wheel';
import { NO_SHELVES } from '../src/renderer/lib/collections';
import type { LibraryGame } from '../src/shared/home';

const game = (id: string, over: Partial<LibraryGame> = {}): LibraryGame => ({
  id, name: `Game ${id}`, kind: 'game', cover: 'made-up.png', hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 90, minutesThisWeek: null, lastPlayed: '2026-12-01T10:00:00Z', ...over,
});
const games = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((id) => game(id));

describe('Spin the wheel', () => {
  it('stops with the winner under the pointer, wherever it was before', () => {
    for (const count of [2, 3, 5, 8, 12]) {
      let turned = 0;
      for (let winner = 0; winner < count; winner++) {
        for (const spot of [0, 0.5, 0.999]) {
          const next = turnTo(turned, count, winner, spot);
          expect(next - turned).toBeGreaterThanOrEqual(6 * 360);
          expect(underPointer(next, count)).toBe(winner);
          turned = next;
        }
      }
    }
  });
  it('fills itself with up to 8 different games, never hidden ones or apps', () => {
    const library = [...games, game('app', { kind: 'app' }), game('away', { installed: false })];
    const filled = fillWheel('installed', library, { ...NO_SHELVES, hidden: ['a'] });
    expect(new Set(filled).size).toBe(8);
    for (const id of ['a', 'app', 'away']) expect(filled).not.toContain(id);
  });
  it('offers only what has enough games', () => {
    const shelves = { ...NO_SHELVES, next: ['a', 'b'], favourites: ['c'], collections: [{ id: 4, name: 'Later', games: ['a', 'd'], rules: null }] };
    expect(wheelSources(games, shelves).map(({ name }) => name)).toEqual(['Play next', 'Installed games', 'Later']);
  });
});

describe('Guess the game', () => {
  const now = new Date(2027, 0, 1, 12);
  const puzzle = puzzleFor('2027-01-01', null, games)!;
  const answer = games.find(({ id }) => id === puzzle.game)!;
  const wrong = games.filter((one) => one !== answer);

  it('has the same game all day, whatever order the library is in', () => {
    expect(puzzleFor('2027-01-01', null, games.toReversed())!.game).toBe(puzzle.game);
    expect(puzzleFor('2027-01-01', puzzle, games)).toBe(puzzle);
  });
  it('has a different game the next day, and varies', () => {
    const days = Array.from({ length: 28 }, (_, at) => `2027-02-${String(at + 1).padStart(2, '0')}`);
    let last = puzzle;
    for (const day of days) {
      const next = puzzleFor(day, last, games)!;
      expect(next.game).not.toBe(last.game);
      last = next;
    }
    expect(new Set(days.map((day) => puzzleFor(day, null, games)!.game)).size).toBeGreaterThan(5);
  });
  it('gets clearer and gives more away with each wrong guess, then ends', () => {
    let going = puzzle;
    let blur = blurOf(going);
    const given: number[] = [];
    for (const guess of wrong.slice(0, 5)) {
      going = guessed(going, guess, answer);
      expect(blurOf(going)).toBeLessThan(blur);
      blur = blurOf(going);
      given.push(hints(going, answer, now).length);
    }
    expect(given).toEqual([0, 1, 2, 3, 3]);
    expect(guessed(going, wrong[0]!, answer)).toBe(going);
    const over = guessed(going, wrong[5]!, answer);
    expect([over.state, blurOf(over)]).toEqual(['missed', 0]);
  });
  it('counts days in a row, and starts again after a missed one', () => {
    const solved = guessed({ ...puzzle, streak: 2, best: 5 }, answer, answer);
    expect(solved).toMatchObject({ state: 'solved', streak: 3, best: 5, solved: '2027-01-01' });
    expect(resultLine(solved)).toBe('On your first guess! 3 days in a row, and your best is 5 days.');
    expect(puzzleFor('2027-01-02', solved, games)!.streak).toBe(3);
    expect(puzzleFor('2027-01-03', solved, games)).toMatchObject({ streak: 0, best: 5 });
    expect(givenUp({ ...puzzle, streak: 2 })).toMatchObject({ state: 'missed', streak: 0 });
    expect(puzzleFor('2027-03-01', { ...solved, day: '2027-02-28', solved: '2027-02-28' }, games)!.streak).toBe(3);
  });
  it('accepts another card with the same name', () => {
    expect(guessed(puzzle, game('copy', { name: answer.name }), answer).state).toBe('solved');
  });
  it('starts again if its game goes before it is solved, but never after', () => {
    const left = wrong;
    expect(puzzleFor('2027-01-01', puzzle, left)!.game).not.toBe(puzzle.game);
    const solved = guessed(puzzle, answer, answer);
    expect(puzzleFor('2027-01-01', solved, left)).toBe(solved);
  });
  it('needs a few games with a store’s cover', () => {
    expect(puzzleFor('2027-01-01', null, games.slice(0, 4))).toBeNull();
    expect([game('x'), game('x', { cover: null }), game('x', { kind: 'app' }), game('x', { stores: ['own'] })].map(canBeGuessed)).toEqual([true, false, false, false]);
  });
});

it('moves a game past the next one the owner can see', () => {
  const all = ['a', 'hidden', 'b', 'c'];
  const shown = ['a', 'b', 'c'];
  const moved = (id: string, by: 1 | -1) => all.filter((one) => one !== id).toSpliced(placeBeside(all, shown, id, by)!, 0, id);
  expect(moved('a', 1)).toEqual(['hidden', 'b', 'a', 'c']);
  expect(moved('c', -1)).toEqual(['a', 'hidden', 'c', 'b']);
  expect(moved('b', -1)).toEqual(['b', 'a', 'hidden', 'c']);
  expect([placeBeside(all, shown, 'a', -1), placeBeside(all, shown, 'c', 1), placeBeside(all, shown, 'gone', 1)]).toEqual([null, null, null]);
});

it('only clicks for something that can be pressed', () => {
  const inside = (found: { off: boolean } | null) => ({ closest: () => found && { matches: () => found.off } }) as unknown as Element;
  expect([pressSound(inside(null)), pressSound(inside({ off: true })), pressSound(inside({ off: false }))]).toEqual([null, null, 'press']);
});
