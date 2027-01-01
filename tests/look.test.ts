import { describe, expect, it } from 'vitest';
import { bars, compare, placeLook, timeLabel, timeLine, unlockedLine } from '../src/renderer/lib/look';
import type { Achievement, GameDetails, LibraryGame } from '../src/shared/home';

const now = new Date('2027-01-01T12:00:00Z');
const game = (over: Partial<LibraryGame> = {}): LibraryGame => ({
  id: 'a', name: 'A', kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: 2 * 1024 ** 3,
  minutesTwoWeeks: null, minutesPlayed: 90, minutesThisWeek: null, lastPlayed: null, ...over,
});
const details = (over: Partial<GameDetails> = {}): GameDetails => ({ about: null, developers: [], achievements: null, problem: null, ...over });
const unlocked = (...all: boolean[]) => all.map((unlocked, id) => ({ id: String(id), unlocked }) as Achievement);

describe('a quick look', () => {
  const page = { width: 1000, height: 700 };
  const look = { width: 270, height: 200 };
  const cover = { left: 100, top: 100, right: 400, bottom: 240 };
  it('goes beside the cover, on whichever side has room', () => {
    expect(placeLook(cover, look, page, false)).toEqual({ left: 412, top: 100 });
    expect(placeLook({ ...cover, left: 650, right: 950 }, look, page, false)).toEqual({ left: 368, top: 100 });
  });
  it('goes under the cover in a list, or above near the bottom', () => {
    expect(placeLook(cover, look, page, true)).toEqual({ left: 100, top: 252 });
    expect(placeLook({ ...cover, top: 560, bottom: 640 }, look, page, true)).toEqual({ left: 100, top: 348 });
  });
  it('always stays in the window', () => {
    expect(placeLook({ left: 10, top: 650, right: 990, bottom: 900 }, look, page, false)).toEqual({ left: 12, top: 488 });
    expect(placeLook({ left: 10, top: -80, right: 200, bottom: 60 }, look, page, false).top).toBe(12);
  });
  it('tells nothing played from nothing recorded', () => {
    expect([90, 0, null].map((minutesPlayed) => timeLine(game({ minutesPlayed })))).toEqual(['1 h 30 min', 'None', 'Not recorded']);
    expect([game(), game({ minutesTimed: 90 }), game({ kind: 'app' })].map(timeLabel)).toEqual(['Time played', 'Timed by Aether', 'Time used']);
  });
  it('says how many achievements are unlocked once it knows', () => {
    expect(unlockedLine(game(), null)).toEqual({ text: 'Checking…' });
    expect(unlockedLine(game(), new Map())).toEqual({ text: 'None saved on this PC' });
    expect(unlockedLine(game(), new Map([['a', { gameId: 'a', unlocked: 44, total: 48 }]]))).toEqual({ text: '44 of 48', share: 91 });
  });
});

describe('comparing two games', () => {
  const other = game({ id: 'b', installed: false, sizeBytes: null, minutesPlayed: 30 });
  const measure = (name: string, one: GameDetails | null, two: GameDetails | null, games: [LibraryGame, LibraryGame] = [game(), other]) => compare(games, [one, two], now).find((each) => each.name === name)!;
  it('gives the longer time a full bar', () => {
    expect(bars(measure('Time played', null, null))).toEqual([100, 33]);
    expect(bars(measure('Time played', null, null, [game({ minutesPlayed: 0 }), game({ minutesPlayed: null })]))).toEqual([0, null]);
    expect(bars(measure('Last played', null, null))).toEqual([null, null]);
  });
  it('uses what a game would take up if it isn’t installed', () => {
    const size = measure('Size', null, details({ installSize: { bytes: 4 * 1024 ** 3, downloadBytes: null } }));
    expect([size.sides.map(({ text }) => text), bars(size)]).toEqual([['2.0 GB', 'About 4.0 GB once installed'], [50, 100]]);
    expect(measure('Size', null, null).sides[1]).toEqual({ text: 'Checking…' });
    expect(measure('Size', null, details()).sides[1]).toEqual({ text: 'Not known' });
  });
  it('compares shares of achievements, and says why there are none', () => {
    const some = measure('Achievements', details({ achievements: unlocked(true, false, false, false) }), details({ achievements: unlocked(true, true) }));
    expect([some.sides.map(({ text }) => text), bars(some)]).toEqual([['1 of 4, 25%', '2 of 2, 100%'], [25, 100]]);
    const texts = (one: GameDetails | null, two: GameDetails | null) => measure('Achievements', one, two).sides.map(({ text }) => text);
    expect(texts(null, details())).toEqual(['Checking…', 'None saved on this PC']);
    expect(texts(details({ achievements: [] }), details({ problem: 'Locked' }))).toEqual(['None in this game', 'Couldn’t be read']);
  });
});
