import { createHash } from 'node:crypto';
import { utimes } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SteamAdapter } from '../src/main/stores/steam';
import { readPlaytimes } from '../src/main/stores/steam/account';
import { parseBinary } from '../src/main/stores/steam/binary';
import { readPage } from '../src/main/stores/steam/page';
import { lockedOnes, percentUnlocked, rarityLine, timePlayed, unlockedOnes } from '../src/renderer/lib/game';
import type { Achievement } from '../src/shared/home';
import { binaryFile, libraryList, localConfig, manifest, newFolder, write, type BinaryValue } from './fixtures';

const icon = (letter: string) => `${letter.repeat(40)}.jpg`;
const entry = (name: string, over: Record<string, BinaryValue> = {}, more: Record<string, BinaryValue> = {}): BinaryValue => ({
  name,
  display: { name: { english: `${name} title`, german: 'Titel' }, desc: { english: `${name} words` }, hidden: 0, icon: icon('a'), icon_gray: icon('b'), ...over },
  ...more,
});
const counts = (stat: string, max: number) => ({ progress: { min_val: 0, max_val: max, value: { operation: 'statvalue', operand1: stat } } });

const list = binaryFile({
  '11': {
    version: 3,
    stats: {
      '1': {
        type: 'ACHIEVEMENTS',
        bits: {
          '0': entry('first'),
          '1': entry('second', { hidden: '1' }),
          '2': entry('fish', {}, counts('fishSold', 500)),
          '3': entry('speed', { name: 'Plain text', desc: '' }, counts('topSpeed', 150)),
          '4': entry('once', {}, counts('fishSold', 1)),
          '31': entry('last', { icon: '../../secret' }),
        },
      },
      '2': { type: 'INT', name: 'fishSold' },
      '3': { type: 'FLOAT', name: 'topSpeed' },
    },
  },
});
const floatBits = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeFloatLE(value);
  return bytes.readInt32LE(0);
};
const done = binaryFile({
  cache: { crc: 1, '1': { data: 1 | (1 << 31), achievementtimes: { '0': 1700000000 } }, '2': { data: 460 }, '3': { data: floatBits(132.7) } },
});
const page = JSON.stringify([
  ['descriptions', { data: { strSnippet: 'Sun &amp; sand' } }],
  ['associations', { data: { rgDevelopers: [{ strName: 'Someone' }, { strName: null }] } }],
  ['achievementmap', { data: JSON.stringify([[11, [['first', { flAchieved: 80.5 }], ['fish', { flAchieved: 900 }]]]]) }],
  ['achievements', { data: { vecUnachieved: [{ strID: 'second', flAchieved: 3.2 }] } }],
]);

async function steamWith(files: Record<string, string | Buffer>) {
  const steam = await newFolder();
  await write(steam, 'steamapps/libraryfolders.vdf', libraryList([steam]));
  await write(steam, 'steamapps/appmanifest_11.acf', manifest(11, 'Test game', { LastPlayed: '1700000000' }));
  for (const [name, contents] of Object.entries(files)) await write(steam, name, contents);
  return { steam, adapter: new SteamAdapter(async () => steam) };
}

describe('Steam’s binary files', () => {
  it('reads groups, text and numbers', () => {
    const root = parseBinary(binaryFile({ A: { b: 'words', c: -5, d: { float: 0.5 } } }));
    expect(root.get('a')).toEqual(new Map([['b', 'words'], ['c', '-5'], ['d', '0.5']]));
  });
  it('refuses a damaged file at any length instead of hanging or guessing', () => {
    for (let length = 0; length < list.length; length++) expect(() => parseBinary(list.subarray(0, length))).toThrow();
    expect(() => parseBinary(Buffer.from([5, 65, 0, 8]))).toThrow();
    expect(() => parseBinary(Buffer.from('\0a\0'.repeat(50)))).toThrow();
  });
});

describe('achievements', () => {
  it('puts together the list, what’s unlocked, progress and rarity', async () => {
    const { steam, adapter } = await steamWith({
      'userdata/5/config/localconfig.vdf': localConfig({}),
      'userdata/5/config/librarycache/11.json': page,
      'appcache/stats/UserGameStatsSchema_11.bin': list,
      'appcache/stats/UserGameStats_5_11.bin': done,
    });
    const { about, developers, achievements, problem } = await adapter.details('11');
    expect({ about, developers, problem }).toEqual({ about: 'Sun & sand', developers: ['Someone'], problem: null });
    const [first, second, fish, speed, once, last] = achievements!;
    expect(achievements).toHaveLength(6);
    expect(first).toEqual({
      id: 'first', name: 'first title', description: 'first words', hidden: false, unlocked: true,
      unlockedAt: '2023-11-14T22:13:20.000Z', progress: null, rarity: 80.5, picture: icon('a'),
    });
    expect(second).toMatchObject({ unlocked: false, hidden: true, rarity: 3.2, picture: icon('b') });
    expect(fish).toMatchObject({ progress: { done: 460, total: 500 }, rarity: null });
    expect(speed!.name).toBe('Plain text');
    expect(speed!.progress!.done).toBeCloseTo(132.7);
    expect(once!.progress).toBeNull();
    expect(last).toMatchObject({ unlocked: true, unlockedAt: null, picture: null });

    const name = createHash('sha1').update(icon('a')).digest('hex');
    expect(adapter.achievementPicture('11', icon('a'))).toBe(path.join(steam, 'appcache', 'achievementscache', '11', name));
    expect(adapter.achievementPicture('11', '../secret')).toBeNull();
    expect(adapter.achievementPicture('../11', icon('a'))).toBeNull();
  });
  it('shows everything as locked before the first time playing', async () => {
    const { adapter } = await steamWith({ 'appcache/stats/UserGameStatsSchema_11.bin': list });
    expect((await adapter.details('11')).achievements!.every(({ unlocked }) => !unlocked)).toBe(true);
  });
  it('tells apart none, not saved and damaged', async () => {
    const none = await steamWith({ 'appcache/stats/UserGameStatsSchema_11.bin': binaryFile({ '11': { version: 1 } }) });
    expect(await none.adapter.details('11')).toMatchObject({ achievements: [], problem: null });
    const unsaved = await steamWith({});
    expect(await unsaved.adapter.details('11')).toMatchObject({ achievements: null, problem: null });
    const damaged = await steamWith({ 'appcache/stats/UserGameStatsSchema_11.bin': list.subarray(0, 40) });
    expect(await damaged.adapter.details('11')).toMatchObject({ achievements: null, problem: expect.stringContaining('couldn’t be read') });
  });
  it('copes with a saved page of any shape', () => {
    for (const odd of ['[]', '{}', 'null', '[1,["achievements"],["descriptions",{"data":5}],["achievementmap",{"data":"{"}]]']) {
      expect(readPage(odd)).toEqual({ about: null, developers: [], rarity: new Map() });
    }
  });
});

describe('Steam’s playtime', () => {
  const now = 1_700_100_000_000;
  it('reads totals, and ignores a two-week time left over from before', async () => {
    const { steam } = await steamWith({
      'userdata/5/config/localconfig.vdf': localConfig({
        11: { LastPlayed: '1700000000', Playtime: '458', Playtime2wks: '61' },
        22: { LastPlayed: '1600000000', Playtime: '90', Playtime2wks: '61' },
        33: { cloud: 'x' },
        44: { LastPlayed: '99999999999999', Playtime: '-3' },
      }),
    });
    const times = await readPlaytimes(steam, '5', now);
    expect(times.get('11')).toEqual({ minutes: 458, minutesTwoWeeks: 61, lastPlayed: 1700000000 });
    expect(times.get('22')).toMatchObject({ minutes: 90, minutesTwoWeeks: 0 });
    for (const id of ['33', '44']) expect(times.get(id)).toEqual({ minutes: null, minutesTwoWeeks: null, lastPlayed: 0 });
  });
  it('adds them to a scan, for whoever used Steam last', async () => {
    const { steam, adapter } = await steamWith({
      'userdata/5/config/localconfig.vdf': localConfig({ 11: { LastPlayed: '1600000000', Playtime: '458' } }),
      'userdata/6/config/localconfig.vdf': localConfig({ 11: { Playtime: '1' } }),
    });
    await utimes(path.join(steam, 'userdata/6/config/localconfig.vdf'), 1, 1);
    // The game's own record is newer here, so that date wins.
    expect((await adapter.scan()).games[0]).toMatchObject({ minutesPlayed: 458, lastPlayed: '2023-11-14T22:13:20.000Z' });
  });
  it('still finds the games when the times are damaged', async () => {
    const { adapter } = await steamWith({ 'userdata/5/config/localconfig.vdf': '"broken' });
    const { games, problems } = await adapter.scan();
    expect(games[0]).toMatchObject({ name: 'Test game', minutesPlayed: null });
    expect(problems).toEqual([expect.stringContaining('playtime')]);
  });
});

describe('the game page', () => {
  const one = (id: string, over: Partial<Achievement> = {}): Achievement => ({
    id, name: id, description: '', hidden: false, unlocked: false, unlockedAt: null, progress: null, rarity: null, picture: null, ...over,
  });
  const ids = (achievements: Achievement[]) => achievements.map(({ id }) => id);
  it('puts the newest unlocked and the closest locked first', () => {
    const all = [
      one('secret', { hidden: true, rarity: 99 }),
      one('unknown'),
      one('common', { rarity: 70 }),
      one('half', { progress: { done: 5, total: 10 } }),
      one('nearly', { progress: { done: 9, total: 10 } }),
      one('undated', { unlocked: true }),
      one('old', { unlocked: true, unlockedAt: '2025-01-01T00:00:00Z' }),
      one('new', { unlocked: true, unlockedAt: '2026-01-01T00:00:00Z' }),
    ];
    expect(ids(lockedOnes(all))).toEqual(['nearly', 'half', 'common', 'unknown', 'secret']);
    expect(ids(unlockedOnes(all))).toEqual(['new', 'old', 'undated']);
  });
  it('writes figures plainly', () => {
    expect([percentUnlocked(138, 139), percentUnlocked(139, 139), percentUnlocked(0, 0)]).toEqual([99, 100, 0]);
    expect([0.02, 0.44, 9, 34.2].map(rarityLine)).toEqual(['Under 0.1% of players', '0.4% of players', '9% of players', '34% of players']);
    expect([13, 458, 116543].map(timePlayed)).toEqual(['13 min', '7 h 38 min', '1,942 h']);
  });
});
