import { describe, expect, it } from 'vitest';
import { bubbleFor, journey, stopFor, unitFor, type Box, type Point } from '../src/renderer/lib/travel';

const room = { width: 1280, height: 800 };
const ground = 740;
const size = { width: 360, height: 230 };
const at = (x: number, y: number): Box => ({ x, y, width: 100, height: 40 });
const place = (x: number, y: number, full = 1): Point => ({ x, y, size: full });
const stopAt = (target: Box | null, along = 0.4) => stopFor(target, room, ground, size, false, along);
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('where Nimbus stands', () => {
  it('is on the ground with nothing to point at, facing the middle', () => {
    expect(stopAt(null)).toEqual({ x: 512, y: ground, left: false, on: 'ground' });
    expect(stopAt(null, 0.6)).toMatchObject({ x: 768, left: true });
  });

  it('is on a cloud under something high, and on top of something low', () => {
    const high = at(600, 80);
    const under = stopAt(high);
    expect(under.on).toBe('cloud');
    // All of him is below it, party hat and all.
    expect(under.y - 740 * unitFor(room)).toBeGreaterThan(120);
    expect(stopFor(high, room, ground, size, true, 0.4).y).toBeGreaterThan(under.y);
    expect(stopAt(at(600, 640))).toMatchObject({ x: 650, y: 640, on: 'target' });
  });

  it('never covers what he points at with himself or his bubble, and stays in the window', () => {
    for (const x of [0, 200, 600, 900, 1180]) {
      for (const y of [10, 80, 200, 640, 700]) {
        const target = at(x, y);
        const stop = stopAt(target);
        const bubble = bubbleFor(stop, target, room, size);
        const box = { ...bubble, ...size };
        expect(overlap(box, target), `${x}, ${y}`).toBe(false);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(room.width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(room.height);
        // It's beside him, and its tail is on the side where he is.
        expect(bubble.side === 'left' ? box.x + box.width < stop.x : box.x > stop.x).toBe(true);
      }
    }
  });

  it('puts the bubble over him or under him in a narrow window', () => {
    const narrow = { width: 420, height: 700 };
    const stop = stopFor(null, narrow, 640, size, false, 0.4);
    const bubble = bubbleFor(stop, null, narrow, size);
    expect(bubble.side).toBe('above');
    expect(bubble.y + size.height).toBeLessThan(stop.y - 740 * unitFor(narrow));
    expect(bubble.x).toBeGreaterThanOrEqual(0);
    expect(bubble.x + size.width).toBeLessThanOrEqual(narrow.width);
  });
});

describe('how he gets there', () => {
  const acts = (from: Point, to: Point) => journey(from, to, ground).map(({ act }) => act);

  it('runs along the ground, and leaps to anything else', () => {
    expect(acts(place(100, ground), place(900, ground))).toEqual(['run']);
    expect(acts(place(100, ground), place(900, 300))).toEqual(['run', 'crouch', 'air', 'land']);
    expect(acts(place(800, ground), place(900, 300))).toEqual(['crouch', 'air', 'land']);
    expect(acts(place(900, 300), place(100, ground))).toEqual(['crouch', 'air', 'land', 'run']);
    expect(acts(place(600, 300), place(1100, 280))).toEqual(['crouch', 'air', 'land']);
    // From his smaller place on Home he leaps, growing on the way.
    expect(acts(place(1000, 200, 0.5), place(512, ground)).slice(0, 3)).toEqual(['crouch', 'air', 'land']);
    expect(journey(place(5, ground), place(5, ground), ground)).toEqual([]);
  });

  it('starts where he is, ends where he should be, and never skips in between', () => {
    const from = [place(-100, ground), place(900, 300), place(640, 500, 0.6), place(100, 735)];
    const to = [place(512, ground), place(1180, 270), place(300, 640), place(1500, ground)];
    for (const start of from) {
      for (const end of to) {
        const path = journey(start, end, ground).flatMap(({ path }) => path);
        expect(path[0]!.x).toBeCloseTo(start.x);
        expect(path[0]!.y).toBeCloseTo(start.y);
        expect(path.at(-1)!.x).toBeCloseTo(end.x);
        expect(path.at(-1)!.y).toBeCloseTo(end.y);
        expect(path.at(-1)!.size).toBeCloseTo(end.size);
        for (const [index, one] of path.entries()) if (index) expect(Math.hypot(one.x - path[index - 1]!.x, one.y - path[index - 1]!.y)).toBeLessThan(60);
      }
    }
  });

  it('goes over the top on the way, and takes under 3 seconds', () => {
    const legs = journey(place(100, ground), place(1180, 270), ground);
    expect(Math.min(...legs.find(({ act }) => act === 'air')!.path.map(({ y }) => y))).toBeLessThan(270);
    expect(legs.reduce((sum, { lasts }) => sum + lasts, 0)).toBeLessThan(3000);
  });
});
