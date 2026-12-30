import { describe, expect, it } from 'vitest';
import { canOpen, loadedShare, LONGEST, SHORTEST } from '../src/renderer/lib/loading';

const nothing = { library: false, store: false };
const everything = { library: true, store: true };

it('fills the bar as each part loads', () => {
  expect([nothing, { library: true, store: false }, everything].map(loadedShare)).toEqual([33, 67, 100]);
});

describe('canOpen', () => {
  it('waits for everything', () => {
    expect(canOpen({ library: true, store: false }, SHORTEST, true)).toBe(false);
    expect(canOpen({ library: false, store: true }, SHORTEST, true)).toBe(false);
    expect(canOpen(everything, SHORTEST, true)).toBe(true);
  });
  it('lets the mascot finish his jump', () => expect(canOpen(everything, SHORTEST, false)).toBe(false));
  it('never just flashes', () => expect(canOpen(everything, SHORTEST - 1, true)).toBe(false));
  it('opens anyway if something never loads', () => {
    expect(canOpen(nothing, LONGEST - 1, true)).toBe(false);
    expect(canOpen(nothing, LONGEST, false)).toBe(true);
  });
});
