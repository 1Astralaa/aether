import { describe, expect, it } from 'vitest';
import { canMove, nextStop } from '../src/renderer/lib/sideways';

describe('rows that move sideways', () => {
  it('knows when a row is at its end, so the page can move instead', () => {
    expect(canMove(0, 500, -100)).toBe(false);
    expect(canMove(0, 500, 100)).toBe(true);
    expect(canMove(499.5, 500, 100)).toBe(false);
    expect(canMove(500, 500, -100)).toBe(true);
    expect(canMove(0, 0, 100)).toBe(false);
  });
  it('stops an arrow with a whole card at the left', () => {
    expect(nextStop(0, 1000, 200, 1)).toBe(800);
    expect(nextStop(130, 1000, 200, 1)).toBe(800);
    expect(nextStop(930, 1000, 200, -1)).toBe(200);
    expect(nextStop(200, 1000, 200, -1)).toBe(0);
    expect(nextStop(0, 200, 300, 1)).toBe(300);
  });
});
