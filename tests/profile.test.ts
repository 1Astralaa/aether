import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { greeting } from '../src/renderer/lib/home';
import { LONGEST_NAME, LONGEST_STATUS, middle, pictureOf, PICTURES, platforms, totals, totalsNote, weekday, weekGames, weekNote } from '../src/renderer/lib/profile';
import type { LibraryGame, LibraryScan, StoreAccount, StoreId, Week } from '../src/shared/home';

const ids = PICTURES.flatMap(({ pictures }) => pictures).map(({ id }) => id);

describe('the pictures', () => {
  it('are the ones the engine knows', () => {
    const engine = readFileSync('src-tauri/core/src/profile.rs', 'utf8');
    const listed = engine.match(/pub const PICTURES[^=]*= \[([^\]]*)\]/)![1]!.match(/[\w-]+(?=")/g);
    expect(ids).toEqual(listed);
    expect(engine).toContain(`LONGEST_NAME: usize = ${LONGEST_NAME};`);
    expect(engine).toContain(`LONGEST_STATUS: usize = ${LONGEST_STATUS};`);
  });
  it('each say where they came from', () => {
    const files = readdirSync('src/renderer/assets/profile').filter((name) => !name.endsWith('.md'));
    expect(files.map((name) => name.replace(/\.\w+$/, '')).toSorted()).toEqual(ids.toSorted());
    const sources = readFileSync('src/renderer/assets/profile/SOURCES.md', 'utf8');
    for (const id of ids) expect(sources).toMatch(new RegExp(`\`${id}(\\.webp)?\``));
  });
  it('fall back to the mascot', () => {
    const mascot = pictureOf({ picture: 'mascot', own: null });
    expect(pictureOf({ picture: 'gone', own: null })).toBe(mascot);
    expect(pictureOf({ picture: null, own: null })).toBe(mascot);
    expect(pictureOf({ picture: null, own: 'mine' })).toBe('mine');
    expect(pictureOf({ picture: 'wave', own: 'mine' })).not.toBe('mine');
  });
});

it('cuts a square from the middle', () => {
  expect(middle(1000, 600)).toEqual({ x: 200, y: 0, side: 600 });
  expect(middle(601, 1000)).toEqual({ x: 0, y: 199, side: 601 });
});

it('greets the owner by name, if they gave one', () => {
  const evening = new Date(2026, 11, 30, 19);
  expect(greeting(evening, 'Marlowe')).toBe('Good evening, Marlowe');
  expect(greeting(evening, null)).toBe('Good evening');
});

const game = (stores: StoreId[], installed: boolean, minutesPlayed: number | null, kind: LibraryGame['kind'] = 'game') => ({ kind, stores, installed, installedFrom: installed ? stores.slice(0, 1) : [], minutesPlayed }) as LibraryGame;

it('adds up games but not apps', () => {
  expect(totals([game(['steam'], true, 60), game(['gog'], false, null), game(['steam'], true, 500, 'app')])).toEqual({ games: 2, installed: 1, minutes: 60, timed: 0 });
  expect(totals([game(['gog'], true, null)]).minutes).toBeNull();
});

it('says how much of the total only Aether timed', () => {
  const { minutes, timed } = totals([game(['steam'], true, 60), { ...game(['epic'], true, 90), minutesTimed: 90 }]);
  expect([minutes, timed]).toEqual([150, 90]);
  expect(totalsNote(minutes, timed)).toBe('As your stores recorded it, with 1 h 30 min timed by Aether');
  expect([totalsNote(60, 0), totalsNote(90, 90)]).toEqual(['In total, as your stores recorded it', 'Timed by Aether']);
});

it('only says how many the owner has where it knows', () => {
  const account = (store: StoreId, state: StoreAccount['state']): StoreAccount => ({ store, state, checkedAt: null, problem: null });
  const scan = { games: [game(['steam', 'epic'], true, 1), game(['steam'], false, 1), game(['epic'], true, null), game(['steam'], true, 1, 'app')], storesFound: ['steam', 'epic'] } as unknown as LibraryScan;
  const of = (state: StoreAccount['state']) => platforms([account('steam', state), account('epic', 'unavailable'), account('gog', 'unavailable')], scan).map(({ games, note }) => `${games}. ${note}`);
  expect(of('connected')).toEqual(['2 games. 1 installed', '1 game. Only counts installed games', 'No games. Not found on this PC']);
  expect(of('ready')[0]).toBe('1 game. Only counts installed games');
  expect(platforms([account('epic', 'unavailable')], { ...scan, storesWhole: ['epic'] })[0]).toMatchObject({ games: '2 games', note: '1 installed' });
  expect(of('hidden')[0]).toBe('Hidden. Disconnected, so its games are out of view');
});

describe('the last 7 days', () => {
  const week: Week = { minutes: 180, missedMinutes: 0, days: [], gameCount: 2, most: 'Thaw', since: null };
  it('names the game played most', () => {
    expect(weekGames(week)).toBe('2 games, mostly Thaw');
    expect(weekGames({ ...week, gameCount: 1 })).toBe('All on Thaw');
    expect(weekGames({ ...week, gameCount: 0, most: null })).toBe('Nothing played');
  });
  it('says what could be missing', () => {
    expect(weekNote(week)).toBe('Timed while Aether was open. Time you played while it was closed can be missing.');
    expect(weekNote({ ...week, since: '2026-12-29' })).toContain('started timing your games on Tuesday, so anything before that is missing.');
    expect(weekNote({ ...week, missedMinutes: 40 })).toContain('40 min that Steam counted while Aether was closed');
  });
  it('knows each day', () => expect(weekday('2027-01-17', 'short')).toBe('Sun'));
});
