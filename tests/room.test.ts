import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { onFloor, type Moment } from '../src/renderer/lib/mascot';
import { changeWall, findUnlocked, finishedOn, FRAMES, inView, onWall, skyAt, sortUnlocked, startLine, trophyLine, trophySize } from '../src/renderer/lib/room';
import type { LibraryGame, ProfileAchievement, Room, Trophy } from '../src/shared/home';

const one = (id: string, rarity: number | null, unlockedAt: string | null = null, gameId = 'thaw'): ProfileAchievement => ({ gameId, game: gameId === 'thaw' ? 'The Long Thaw' : 'Kite District', id, name: id, description: `About ${id}`, unlockedAt, rarity, picture: null });
const unlocked = [one('Snow', 40, '2026-05-01T10:00:00.000Z'), one('Ice', null, '2026-07-01T10:00:00.000Z'), one('String', 2.5, null, 'kite'), ...['a', 'b', 'c', 'd', 'e'].map((id, at) => one(id, 50 + at))];
const names = (all: { id: string }[]) => all.map(({ id }) => id);
const trophy = (over: Partial<Trophy> = {}): Trophy => ({ gameId: 'thaw', finished: '2026-05-03T12:00:00.000Z', achievements: 48, added: 0, ...over });

it('has as many frames as the engine allows', () => {
  expect(readFileSync('src-tauri/core/src/profile.rs', 'utf8')).toContain(`FRAMES: usize = ${FRAMES};`);
});

it('puts the rarest on the wall until the owner chooses', () => {
  expect(names(onWall({ unlocked, shown: null }))).toEqual(['String', 'Snow', 'a', 'b', 'c', 'd']);
  expect(names(onWall({ unlocked, shown: [{ gameId: 'thaw', id: 'Ice' }, { gameId: 'kite', id: 'Snow' }] }))).toEqual(['Ice']);
  expect(onWall({ unlocked, shown: [] })).toEqual([]);
});

it('puts one up or takes it down, and never more than fit', () => {
  const wall = onWall({ unlocked, shown: null });
  expect(names(changeWall(wall, wall[0]!, false))).toEqual(['Snow', 'a', 'b', 'c', 'd']);
  expect(names(changeWall(wall.slice(0, 2), unlocked[1]!, true))).toEqual(['String', 'Snow', 'Ice']);
  expect(names(changeWall(wall, unlocked[1]!, true))).toEqual(names(wall));
});

it('sorts and finds what could go up', () => {
  expect(names(sortUnlocked(unlocked, 'rarest')).at(-1)).toBe('Ice');
  expect(names(sortUnlocked(unlocked, 'newest')).slice(0, 2)).toEqual(['Ice', 'Snow']);
  expect(names(findUnlocked(unlocked, ' kite  STRING '))).toEqual(['String']);
  expect(findUnlocked(unlocked, ' ')).toBe(unlocked);
});

it('leaves out games that are hidden or gone', () => {
  const room: Room = { trophies: [trophy(), trophy({ gameId: 'kite' })], started: [{ gameId: 'kite', unlocked: 1, total: 2 }], unlocked, shown: [{ gameId: 'kite', id: 'String' }] };
  const seen = inView(room, [{ id: 'thaw' } as LibraryGame]);
  expect([seen.trophies.length, seen.started, seen.shown]).toEqual([1, [], []]);
  expect(names(seen.unlocked)).not.toContain('String');
});

it('describes a trophy', () => {
  expect([1, 19, 20, 49, 50].map((achievements) => trophySize(trophy({ achievements })))).toEqual(['small', 'small', 'medium', 'medium', 'large']);
  expect(finishedOn(trophy())).toBe('3 May 2026');
  expect(finishedOn(trophy({ finished: null }))).toBe('Date not known');
  expect(trophyLine(trophy())).toBe('All 48 unlocked');
  expect(trophyLine(trophy({ achievements: 1, added: 2 }))).toBe('Its only achievement unlocked, and 2 added since');
  expect(startLine({ gameId: 'thaw', unlocked: 199, total: 200 })).toBe('199 of 200, 99%');
});

it('goes by the clock', () => {
  expect([3, 7, 12, 18, 22].map((hour) => skyAt(new Date(2026, 11, 30, hour)))).toEqual(['night', 'evening', 'day', 'evening', 'night']);
  const at = (hour: number) => new Date(2026, 11, 30, hour);
  const moment = (act: Moment['act']): Moment => ({ act, at: 0.3, left: true, lasts: 1000, runs: 0 });
  expect(onFloor(moment('peek'), at(14))).toMatchObject({ act: 'sit', at: 0.3 });
  expect(onFloor(moment('sleep'), at(2)).at).toBe(1);
  expect(onFloor(moment('sleep'), at(14)).at).toBe(0.3);
});
