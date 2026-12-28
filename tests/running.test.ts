import { expect, it } from 'vitest';
import { runningLine } from '../src/renderer/lib/running';

const now = new Date('2026-12-28T20:00:00Z');
const line = (since: string | null, kind: 'game' | 'app' = 'game') => runningLine({ id: 'steam:1', since }, kind, now);

it('says how long a game has been open', () => {
  expect(line('2026-12-28T18:48:00.000Z')).toBe('Playing for 1 h 12 min');
  expect(line('2026-12-28T19:59:00.000Z')).toBe('Playing for 1 min');
});

it('uses different words for an app', () => {
  expect(line('2026-12-28T18:48:00.000Z', 'app')).toBe('Open for 1 h 12 min');
  expect(line(null, 'app')).toBe('Open now');
});

it('leaves the time out when it has just opened or can’t be right', () => {
  for (const since of [null, 'nonsense', '2026-12-28T19:59:30.000Z', '2026-12-28T21:00:00.000Z']) expect(line(since)).toBe('Playing now');
});
