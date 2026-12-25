import { describe, expect, it } from 'vitest';
import { step, type Motion } from '../src/renderer/lib/glide';

const FRAME = 1 / 60;

describe('moving a row', () => {
  it('gets there without going past', () => {
    let motion: Motion = { at: 0, speed: 0 };
    for (let i = 0; i < 60; i++) {
      const next = step(motion, 800, FRAME);
      expect(next.at).toBeGreaterThan(motion.at);
      expect(next.at).toBeLessThanOrEqual(800);
      motion = next;
    }
    expect(motion.at).toBeCloseTo(800, 0);
  });

  it('never slows down between quick turns of the wheel', () => {
    let motion: Motion = { at: 0, speed: 0 };
    let slowest = Infinity;
    for (let i = 0; i < 40; i++) {
      const target = 200 * (Math.floor(i / 4) + 1);
      const next = step(motion, target, FRAME);
      if (i >= 8) slowest = Math.min(slowest, next.at - motion.at);
      motion = next;
    }
    // 200 pixels every 4 frames is 50 a frame.
    expect(slowest).toBeGreaterThan(35);
  });

  it('takes the same path on slow and fast screens', () => {
    const start: Motion = { at: 0, speed: 300 };
    const twice = step(step(start, 500, FRAME / 2), 500, FRAME / 2);
    const once = step(start, 500, FRAME);
    expect(twice.at).toBeCloseTo(once.at, 6);
    expect(twice.speed).toBeCloseTo(once.speed, 6);
  });
});
