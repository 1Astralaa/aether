import { describe, expect, it } from 'vitest';
import { playedLine } from '../src/renderer/lib/home';
import { playedAs } from '../src/renderer/lib/people';
import { daysNote, onlyTimed, recentPlay, totalNote, upToDate } from '../src/renderer/lib/timed';
import type { LibraryGame, PlayDays } from '../src/shared/home';

const now = new Date(2027, 0, 14, 18);
const game = (over: Partial<LibraryGame>) => ({ kind: 'game', stores: ['epic'], timedStores: ['epic'], minutesPlayed: null, minutesTimed: 0, lastPlayed: null, ...over }) as LibraryGame;
const epic = game({ minutesPlayed: 200, minutesTimed: 200 });
const both = game({ stores: ['steam', 'epic'], minutesPlayed: 660, minutesTimed: 60 });
const steam = game({ stores: ['steam'], timedStores: [], minutesPlayed: 600 });
const days = (over: Partial<PlayDays> = {}): PlayDays => ({ history: [], times: { morning: 0, afternoon: 60, evening: 0, night: 0 }, minutes: 60, missedMinutes: 0, days: [{ day: '2027-01-01', minutes: 60 }], since: '2026-12-28', minutesTimed: 200, ...over });

describe('where a total comes from', () => {
  it('is always said', () => {
    expect(totalNote(epic, [], '2026-12-28', now)).toBe('Timed by Aether since 28 December 2026');
    expect(totalNote(epic, [], null, now)).toBe('Timed by Aether');
    expect(totalNote(both, [], null, now)).toBe('In total, from Steam, plus 1 h on Epic timed by Aether');
    expect(totalNote(steam, [], null, now)).toBe('In total, from Steam');
    expect(totalNote(steam, ['Marlowe', 'Alt'], null, now)).toBe('In total, from Marlowe and Alt');
    expect(totalNote(game({}), [], null, now)).toBe('Aether times it when you play');
    expect(totalNote(game({ kind: 'app' }), [], null, now)).toBe('');
  });
  it('leaves out a store with nothing to add', () => {
    expect(totalNote({ ...both, minutesTimed: 0 }, [], null, now)).toBe('In total, from Steam');
  });
  it('shows on cards too', () => {
    expect(playedLine(epic, now)).toBe('3 hours timed');
    expect(playedLine(both, now)).toBe('11 hours');
    expect([epic, both, steam, game({})].map(onlyTimed)).toEqual([true, false, false, false]);
  });
  it('is only the store’s for one account', () => {
    const one = playedAs({ ...both, playedBy: [{ id: 'main', minutesPlayed: 400, minutesTwoWeeks: 0, lastPlayed: null }] }, 'main');
    expect([one.minutesPlayed, one.minutesTimed]).toEqual([400, 0]);
  });
});

it('keeps the total up with a game that is open', () => {
  expect(upToDate(epic, days({ minutesTimed: 215 }))).toMatchObject({ minutesPlayed: 215, minutesTimed: 215 });
  expect(upToDate(both, days({ minutesTimed: 75 }))).toMatchObject({ minutesPlayed: 675, minutesTimed: 75 });
  expect(upToDate(game({}), days({ minutesTimed: 5 }))).toMatchObject({ minutesPlayed: 5, minutesTimed: 5 });
  expect(upToDate(steam, days({ minutesTimed: 0 }))).toBe(steam);
  expect(upToDate(epic, null)).toBe(epic);
});

it('says what the 14 days leave out', () => {
  expect(daysNote(days(), steam, false, now)).toBe('Timed while Aether was open. Time you played while it was closed can be missing.');
  expect(daysNote(days({ since: '2027-01-05' }), steam, false, now)).toContain('started timing your games on 5 January, so the days before that are empty');
  expect(daysNote(days({ missedMinutes: 40 }), steam, true, now)).toBe('Timed while Aether was open, whichever account was playing. Steam also counted 40 min while Aether was closed, but it doesn’t say which days.');
  expect(daysNote(days(), epic, false, now)).toContain('Epic may have counted more, but Aether can’t read that.');
});

it('shows a first play before Steam has counted it, without giving one account everyone’s time', () => {
  const lately = days({ minutes: 90, days: [{ day: '2027-01-13', minutes: 40 }, { day: '2027-01-14', minutes: 50 }] });
  expect(recentPlay(steam, lately, null)).toEqual({ label: 'Last 14 days', minutes: 90 });
  // Steam's own is longer once it has counted more than Aether saw.
  expect(recentPlay({ ...steam, minutesTwoWeeks: 300 }, lately, null)).toEqual({ label: 'Last 14 days', minutes: 300 });
  expect(recentPlay({ ...steam, minutesTwoWeeks: 30 }, lately, 'Alt')).toEqual({ label: 'Last 14 days', minutes: 30 });
  expect(recentPlay(steam, lately, 'Alt')).toEqual({ label: 'Today', minutes: 50 });
  expect(recentPlay(steam, null, null)).toBeNull();
});
