import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { playingFor, today } from '../src/renderer/lib/overlay';
import { SHORTCUTS } from '../src/shared/home';

const now = new Date('2026-12-27T20:00:00Z');

it('says how long a game has been open', () => {
  expect(playingFor('2026-12-27T18:48:00.000Z', now)).toBe('Playing for 1 h 12 min');
  expect(playingFor('2026-12-27T19:59:30.000Z', now)).toBe('Just started');
});

it('leaves the time out when it can’t be right', () => {
  for (const since of [null, 'nonsense', '2026-12-27T21:00:00.000Z']) expect(playingFor(since, now)).toBeNull();
});

it('names the day', () => {
  expect(today(new Date(2026, 11, 27))).toBe('Sunday 27 December');
});

it('offers the same shortcuts as the engine', () => {
  const engine = readFileSync('src-tauri/core/src/shared.rs', 'utf8');
  const listed = engine.slice(engine.indexOf('pub enum Shortcut {'), engine.indexOf('pub struct OverlayChoice'));
  expect([...listed.matchAll(/rename = "([^"]+)"/g)].map(([, keys]) => keys)).toEqual([...SHORTCUTS]);
});
