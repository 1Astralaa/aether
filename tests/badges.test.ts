import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BADGES, badgeLine, badgesLine, freshLine } from '../src/renderer/lib/badges';
import { DAY_PARTS, favouriteTime } from '../src/renderer/lib/times';
import type { Badge } from '../src/shared/home';

const now = new Date(2027, 0, 14, 18);
const badge = (over: Partial<Badge>): Badge => ({ id: 'days-7', done: 4, goal: 7, earned: null, ...over });

describe('badges', () => {
  it('have a name for each one in the engine', () => {
    const engine = readFileSync('src-tauri/core/src/badges.rs', 'utf8');
    expect(Object.keys(BADGES)).toEqual([...engine.matchAll(/^ +badge\("([^"]+)"/gm)].map(([, id]) => id));
    expect(new Set(Object.values(BADGES).map(({ name }) => name)).size).toBe(Object.keys(BADGES).length);
  });
  it('say how far there is to go, or when they were earned', () => {
    expect(badgeLine(badge({}), now)).toBe('4 of 7 days');
    expect(badgeLine(badge({ id: 'hours-1000', done: 999, goal: 1000 }), now)).toBe('999 of 1,000 hours');
    expect(badgeLine(badge({ done: 7, earned: new Date(2027, 0, 14, 9).toISOString() }), now)).toBe('Earned today');
    expect(badgeLine(badge({ done: 7, earned: new Date(2026, 10, 2, 9).toISOString() }), now)).toMatch(/^Earned 2 Nov/);
    expect(badgesLine({ all: [badge({}), badge({ earned: now.toISOString() })], fresh: [] })).toMatch(/^1 of 2 earned\./);
  });
  it('are mentioned once when they are new', () => {
    expect(freshLine({ all: [], fresh: [] })).toBeNull();
    expect(freshLine({ all: [], fresh: ['days-7'] })).toBe('You earned a badge: Full week. It’s on your profile.');
    expect(freshLine({ all: [], fresh: ['days-7', 'late'] })).toBe('You earned 2 badges. They’re on your profile.');
  });
});

describe('the favourite time to play', () => {
  const play = { started: '2027-01-10T19:00:00Z', minutes: 60, finished: true };
  const played = (morning: number, afternoon: number, evening: number, night: number, plays = 3) => favouriteTime({ times: { morning, afternoon, evening, night }, history: Array(plays).fill(play) });
  it('says when most of it was', () => {
    expect(played(10, 20, 200, 0)).toEqual({ name: 'Evening', line: 'You mostly play this in the evening.' });
    expect(played(0, 0, 10, 90)?.line).toBe('You mostly play this at night.');
  });
  it('says so when there isn’t one clear time', () => {
    expect(played(40, 30, 30, 20)?.line).toBe('You play this at all sorts of times, but most often in the morning.');
  });
  it('waits until there is enough to go by', () => {
    expect([played(0, 0, 59, 0), played(0, 0, 500, 0, 2), played(0, 0, 60, 0)?.name]).toEqual([null, null, 'Evening']);
  });
  it('has the same hours as the engine', () => {
    const engine = readFileSync('src-tauri/core/src/recaps.rs', 'utf8');
    for (const { part, hours } of DAY_PARTS.filter(({ part }) => part !== 'night')) {
      const [from, to] = hours.match(/\d+(?=:)/g)!.map(Number);
      expect(engine).toContain(`${part}: between(${from}, ${to})`);
    }
  });
});
