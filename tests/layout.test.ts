import { describe, expect, it } from 'vitest';
import { appsRow, favouritesRow, mostPlayedRow, newRow, unplayedRow } from '../src/renderer/lib/home';
import { moveRow, resetLibrary, showRow, showsRow } from '../src/renderer/lib/layout';
import type { LibraryGame } from '../src/shared/home';
import { DEFAULT_LAYOUT } from '../src/shared/layout';

const { home, library, profile } = DEFAULT_LAYOUT;
const order = (layout: typeof home) => layout.rows.map(({ row }) => row);

const game = (id: string, over: Partial<LibraryGame> = {}): LibraryGame => ({
  id, name: id, kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: null, lastPlayed: null, ...over,
});
const ids = (games: LibraryGame[]) => games.map(({ id }) => id);

describe('Home’s rows', () => {
  it('move past the next one, and stop at the ends', () => {
    expect(order(moveRow(home, 'news', -1))).toEqual(['pinned', 'last', 'next', 'stores', 'library', 'new', 'news', 'favourites', 'most', 'unplayed', 'apps', 'games']);
    expect(order(moveRow(home, 'stores', 1))).toEqual(['pinned', 'last', 'next', 'library', 'stores', 'new', 'favourites', 'news', 'most', 'unplayed', 'apps', 'games']);
    expect(moveRow(home, 'pinned', -1)).toBe(home);
    expect(moveRow(home, 'games', 1)).toBe(home);
  });
  it('can be hidden and shown without losing their place', () => {
    const hidden = showRow(home, 'library', false);
    expect(order(hidden)).toEqual(order(home));
    expect([showsRow(hidden, 'library'), showsRow(home, 'library'), showsRow(home, 'apps')]).toEqual([false, true, false]);
  });
});

it('moves and hides the profile’s rows the same way', () => {
  expect(moveRow(profile, 'week', -1).rows.slice(0, 3).map(({ row }) => row)).toEqual(['totals', 'week', 'top']);
  expect(showsRow(showRow(profile, 'week', false), 'week')).toBe(false);
});

describe('the rows to choose from', () => {
  it('has the most played games first, installed or not', () => {
    expect(ids(mostPlayedRow([game('a', { minutesPlayed: 5 }), game('b', { minutesPlayed: 90, installed: false }), game('c'), game('d', { minutesPlayed: null }), game('app', { kind: 'app', minutesPlayed: 999 })]))).toEqual(['b', 'a']);
  });
  it('only calls a game unplayed if its store says so', () => {
    const played = '2026-12-01T10:00:00Z';
    expect(ids(unplayedRow([game('a', { installed: false }), game('z'), game('b'), game('c', { minutesPlayed: null }), game('d', { minutesPlayed: 3 }), game('e', { lastPlayed: played })]))).toEqual(['b', 'z', 'a']);
  });
  it('has every favourite, the last played first', () => {
    const library = [game('a'), game('b', { installed: false }), game('app', { kind: 'app', lastPlayed: '2026-12-01T10:00:00Z' }), game('c')];
    expect(ids(favouritesRow(library, ['b', 'app', 'a', 'gone']))).toEqual(['app', 'a', 'b']);
  });
  it('has games from the last 30 days as new, the newest first', () => {
    const added = (day: string) => ({ added: `2026-12-${day}T10:00:00Z` });
    const library = [game('a', added('05')), game('b', added('20')), game('old', { added: '2026-10-01T10:00:00Z' }), game('had', { added: null }), game('never'), game('app', { kind: 'app', ...added('20') })];
    expect(ids(newRow(library, new Date('2026-12-25T10:00:00Z')))).toEqual(['b', 'a']);
  });
  it('has installed apps', () => {
    expect(ids(appsRow([game('a'), game('app', { kind: 'app' }), game('gone', { kind: 'app', installed: false })]))).toEqual(['app']);
  });
});

it('keeps the order of the games when the Library is put back', () => {
  expect(resetLibrary({ ...library, sort: 'name', style: 'list', stores: false })).toEqual({ ...library, sort: 'name' });
});
