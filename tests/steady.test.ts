import { expect, it } from 'vitest';
import { keepSame } from '../src/renderer/lib/steady';

it('keeps the old copy of a game that is the same, and takes the new one if anything changed', () => {
  const before = [{ id: 'a', pence: 100 }, { id: 'b', pence: 200 }, { id: 'gone', pence: 1 }];
  const after = [{ id: 'new', pence: 5 }, { id: 'b', pence: 150 }, { id: 'a', pence: 100 }];
  const kept = keepSame(before, after);
  expect(kept).toEqual(after);
  expect(kept[2]).toBe(before[0]);
  expect(kept[1]).toBe(after[1]);
});
