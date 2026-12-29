import { describe, expect, it } from 'vitest';
import { canOpen, loadedShare, LONGEST, SHORTEST } from '../src/renderer/lib/loading';

const nothing = { library: false, store: false };
const everything = { library: true, store: true };

it('fills the bar as each part loads', () => {
  expect([nothing, { library: true, store: false }, everything].map(loadedShare)).toEqual([33, 67, 100]);
});

describe('canOpen', () => {
  it('waits for everything', () => {
    expect(canOpen({ library: true, store: false }, SHORTEST)).toBe(false);
    expect(canOpen({ library: false, store: true }, SHORTEST)).toBe(false);
    expect(canOpen(everything, SHORTEST)).toBe(true);
  });
  it('never just flashes', () => expect(canOpen(everything, SHORTEST - 1)).toBe(false));
  it('opens anyway if something never loads', () => {
    expect(canOpen(nothing, LONGEST - 1)).toBe(false);
    expect(canOpen(nothing, LONGEST)).toBe(true);
  });
});
