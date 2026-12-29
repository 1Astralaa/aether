import { describe, expect, it } from 'vitest';
import { cheapest, dayName, duration, greeting, lastGame, libraryRow, money, playedLine, storeRow, weekLine } from '../src/renderer/lib/home';
import type { LibraryGame, StoreGame } from '../src/shared/home';

const at = (hour: number, minute = 0) => new Date(2026, 11, 24, hour, minute);
const game = (over: Partial<LibraryGame>): LibraryGame => ({
  id: 'a', name: 'Test game A', kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: 0, lastPlayed: null, ...over,
});

describe('greeting', () => {
  it.each([
    [4, 59, 'Good evening'], [5, 0, 'Good morning'], [11, 59, 'Good morning'],
    [12, 0, 'Good afternoon'], [17, 59, 'Good afternoon'], [18, 0, 'Good evening'], [0, 0, 'Good evening'],
  ])('at %i:%i says %s', (hour, minute, words) => {
    expect(greeting(at(hour, minute))).toBe(words);
  });
});

describe('dates and times', () => {
  it('counts calendar days, not 24-hour periods', () => {
    expect(dayName(new Date(2026, 11, 23, 23, 59).toISOString(), at(0, 1))).toBe('yesterday');
    expect(dayName(at(0, 1).toISOString(), at(23, 59))).toBe('today');
  });
  it('uses weekdays for a week, then dates, then years', () => {
    expect(dayName(new Date(2026, 11, 20).toISOString(), at(12))).toBe('Sunday');
    expect(dayName(new Date(2026, 11, 14).toISOString(), at(12))).toBe('14 December');
    expect(dayName(new Date(2025, 11, 24).toISOString(), at(12))).toBe('24 December 2025');
  });
  it('writes durations', () => {
    expect([duration(20), duration(60), duration(585)]).toEqual(['20 min', '1 h', '9 h 45 min']);
  });
  it('only says what the store’s record shows when nothing has timed the game', () => {
    expect(playedLine(game({ minutesPlayed: null }), at(12))).toBe('No playtime recorded');
    expect(playedLine(game({ minutesPlayed: null, lastPlayed: at(9).toISOString() }), at(12))).toBe('Last played today');
  });
  it('describes when a game was played', () => {
    expect(playedLine(game({}), at(12))).toBe('Not played yet');
    expect(playedLine(game({ minutesPlayed: 60, lastPlayed: at(9).toISOString() }), at(12))).toBe('1 hour, today');
    expect(playedLine(game({ minutesPlayed: 25, lastPlayed: at(9).toISOString() }), at(12))).toBe('25 min, today');
  });
});

describe('week line', () => {
  it('covers no games, no playing, one game and several', () => {
    expect(weekLine([], at(12))).toBe('Your games will appear here.');
    expect(weekLine([game({})], at(12))).toBe('You haven’t played anything in the last 7 days.');
    const a = game({ minutesThisWeek: 440 });
    expect(weekLine([a], at(12))).toBe('You’ve played Test game A for 7 h 20 min in the last 7 days.');
    expect(weekLine([game({ name: 'Test game B', minutesThisWeek: 145 }), a], at(12))).toBe('You’ve played for 9 h 45 min in the last 7 days, mostly Test game A.');
  });
});

describe('week line before Aether times games', () => {
  const untimed = (over: Partial<LibraryGame>) => game({ minutesPlayed: null, minutesTwoWeeks: null, minutesThisWeek: null, ...over });
  it('never claims that nothing was played', () => {
    expect(weekLine([untimed({ lastPlayed: at(9).toISOString() }), untimed({ id: 'b' })], at(12))).toBe('You last played Test game A today.');
    expect(weekLine([untimed({})], at(12))).toBe('Pick something to play.');
  });
});

describe('the last game', () => {
  const played = (id: string, lastPlayed: string | null, over: Partial<LibraryGame> = {}) => game({ id, lastPlayed, ...over });
  const library = [played('old', '2026-12-01T12:00:00Z'), played('new', '2026-12-20T12:00:00Z', { installed: false }), played('app', '2026-12-23T12:00:00Z', { kind: 'app' }), played('never', null)];
  it('is the one played last, installed or not, and never an app', () => {
    expect(lastGame(library, [])?.id).toBe('new');
    expect(lastGame([played('never', null)], [])).toBeUndefined();
  });
  it('is the one that is open now, if there is one', () => {
    expect(lastGame(library, [{ id: 'app', since: null }, { id: 'old', since: null }])?.id).toBe('old');
  });
  it('isn’t named twice', () => {
    const untimed = library.map((one) => ({ ...one, minutesThisWeek: null }));
    expect(weekLine(untimed, at(12), true)).toBe('Pick up where you left off.');
  });
});

describe('rows', () => {
  it('shows installed games, last played first and unplayed last', () => {
    const row = libraryRow([
      game({ id: 'new' }),
      game({ id: 'old', lastPlayed: '2026-01-01T12:00:00Z' }),
      game({ id: 'gone', installed: false, lastPlayed: '2026-12-24T12:00:00Z' }),
      game({ id: 'recent', lastPlayed: '2026-12-01T12:00:00Z' }),
    ]);
    expect(row.map((g) => g.id)).toEqual(['recent', 'old', 'new']);
  });
  it('leaves out store games that are owned or have no price', () => {
    const sale = (over: Partial<StoreGame>): StoreGame => ({ id: 'x', name: 'X', cover: null, ownedOn: [], prices: [{ store: 'gog', pence: 100 }], ...over });
    expect(storeRow([sale({ id: 'owned', ownedOn: ['steam'] }), sale({ id: 'unpriced', prices: [] }), sale({ id: 'yes' })]).map((g) => g.id)).toEqual(['yes']);
  });
  it('finds the cheapest price', () => {
    expect(cheapest([{ store: 'steam', pence: 2499 }, { store: 'gog', pence: 2124 }])).toEqual({ store: 'gog', pence: 2124 });
    expect(cheapest([])).toBeUndefined();
    expect(money(2124)).toBe('£21.24');
  });
});
