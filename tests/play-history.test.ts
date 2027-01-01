import { expect, it } from 'vitest';
import { playLength } from '../src/renderer/lib/game';
import { pinnedRow } from '../src/renderer/lib/home';
import type { LibraryGame } from '../src/shared/home';

it('only says how long a game was played for when Aether saw it close', () => {
  const play = { started: '2027-01-01T18:00:00.000Z', minutes: 80 };
  const time = playLength({ ...play, finished: true }, false);
  expect(playLength({ ...play, finished: false }, false)).toBe(`At least ${time}`);
  expect(playLength({ ...play, finished: false }, true)).toBe(`${time} so far`);
});

it('shows pinned games in the order they were pinned, without any that are hidden or gone', () => {
  const library = ['a', 'b', 'c'].map((id) => ({ id })) as LibraryGame[];
  expect(pinnedRow(library, ['c', 'gone', 'a']).map(({ id }) => id)).toEqual(['c', 'a']);
});
