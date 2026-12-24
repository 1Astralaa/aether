import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { isOnThisPc } from '../src/main/stores/files';
import { registryKeys } from '../src/main/stores/registry';
import { SteamAdapter } from '../src/main/stores/steam';
import { fileNumber, findAppType } from '../src/main/stores/steam/app-types';
import { group, parseVdf, text } from '../src/main/stores/steam/vdf';
import { appInfoFile, appInfoName, libraryList, manifest, newFolder, write } from './fixtures';

const scan = (folder: string) => new SteamAdapter(async () => folder).scan();

describe('parseVdf', () => {
  it('reads groups, escapes, comments and any capitals', () => {
    const root = parseVdf('// note\n"AppState"\n{\n"Path"\t"D:\\\\Games \\"x\\""\n"Inner" { "a" "" }\n}');
    const app = group(root, 'appstate')!;
    expect(text(app, 'path')).toBe('D:\\Games "x"');
    expect(text(group(app, 'inner')!, 'a')).toBe('');
  });
  it.each(['"a" {', '"a"', '{ }', '"a" "b" }', '"a" "unfinished', 'loose words', '"a" { "b" }', '"a" {'.repeat(40)])('refuses damaged text: %s', (damaged) => {
    expect(() => parseVdf(damaged)).toThrow();
  });
});

describe('Steam’s record of what an app is', () => {
  const file = appInfoFile([{ appId: 111, type: 'Game' }, { appId: 222, type: 'Application' }]);
  it('finds the type of each app', () => {
    expect([111, 222, 333].map((id) => findAppType(file, id))).toEqual(['game', 'application', null]);
  });
  it('refuses a damaged file at any length instead of hanging or guessing', () => {
    for (let length = 0; length < file.length - 10; length++) {
      expect(() => findAppType(file.subarray(0, length), 222)).toThrow();
    }
  });
  it('knows which file an app is in', () => {
    // Public Steam ids, checked against real files.
    expect([228980, 4628710, 471560, 764].map(fileNumber)).toEqual([0x97, 0x00, 0x0c, 0x28]);
  });
});

describe('finding Steam', () => {
  it('reads the registry’s answer', () => {
    const output = '\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    SteamPath    REG_SZ    c:/program files (x86)/steam\r\n\r\n';
    expect(registryKeys(output)[0]!.values.get('steampath')).toBe('c:/program files (x86)/steam');
    expect(registryKeys('ERROR: not found')).toEqual([]);
  });
  it('says so when Steam isn’t there', async () => {
    expect(await new SteamAdapter(async () => null).scan()).toEqual({ found: false, games: [], problems: [] });
  });
  it('never reads network folders, because that would be a connection', () => {
    expect(isOnThisPc('\\\\server\\games')).toBe(false);
    expect(isOnThisPc('//server/games')).toBe(false);
    expect(isOnThisPc('games')).toBe(false);
    expect(isOnThisPc(process.cwd())).toBe(true);
  });
});

describe('scanning', () => {
  it('finds games on every drive once each, with pictures, size and last played', async () => {
    const [steam, other] = [await newFolder(), await newFolder()];
    await write(steam, 'steamapps/libraryfolders.vdf', libraryList([steam, other]));
    await write(steam, 'steamapps/appmanifest_11.acf', manifest(11, 'Test game A', { LastPlayed: '1700000000' }));
    await write(other, 'steamapps/appmanifest_22.acf', manifest(22, 'Test game B'));
    await write(other, 'steamapps/appmanifest_11.acf', manifest(11, 'Test game A'));
    await write(steam, 'appcache/librarycache/11/library_hero.jpg', '');
    await write(steam, 'appcache/librarycache/11/abc123/header.jpg', '');
    const { games, problems } = await scan(steam);
    expect(problems).toEqual([]);
    expect(games).toEqual([
      {
        storeId: '11', name: 'Test game A', kind: 'game', sizeBytes: 1048576, minutesPlayed: null, minutesTwoWeeks: null, lastPlayed: '2023-11-14T22:13:20.000Z',
        coverFile: expect.stringMatching(/11.abc123.header\.jpg$/), heroFile: expect.stringMatching(/11.library_hero\.jpg$/),
      },
      { storeId: '22', name: 'Test game B', kind: 'game', sizeBytes: 1048576, minutesPlayed: null, minutesTwoWeeks: null, lastPlayed: null, coverFile: null, heroFile: null },
    ]);
  });

  it('separates apps, leaves out tools and leaves out games still being installed', async () => {
    const steam = await newFolder();
    await write(steam, 'steamapps/libraryfolders.vdf', libraryList([steam]));
    for (const [id, type] of [[31, 'Application'], [32, 'Tool'], [33, 'Game']] as const) {
      await write(steam, `steamapps/appmanifest_${id}.acf`, manifest(id, `Test ${type}`));
      await write(steam, appInfoName(id), appInfoFile([{ appId: id, type }]));
    }
    await write(steam, 'steamapps/appmanifest_34.acf', manifest(34, 'Half installed', { StateFlags: '1026' }));
    await write(steam, 'steamapps/appmanifest_35.acf', manifest(35, 'Being updated', { StateFlags: '1030' }));
    await write(steam, 'steamapps/appmanifest_36.acf', manifest(36, 'Proton 9.0'));
    const { games } = await scan(steam);
    expect(games.map(({ name, kind }) => [name, kind])).toEqual([['Test Application', 'app'], ['Test Game', 'game'], ['Being updated', 'game']]);
  });

  it('skips damaged files with a reason and keeps the rest', async () => {
    const steam = await newFolder();
    await write(steam, 'steamapps/libraryfolders.vdf', '"libraryfolders" {');
    await write(steam, 'steamapps/appmanifest_41.acf', manifest(41, 'Good game'));
    await write(steam, 'steamapps/appmanifest_42.acf', manifest(42, 'Cut short').slice(0, 40));
    await write(steam, 'steamapps/appmanifest_43.acf', manifest(43, 'Bad id', { appid: '43 & calc' }));
    await write(steam, appInfoName(41), 'nonsense');
    const { games, problems } = await scan(steam);
    expect(games.map(({ name }) => name)).toEqual(['Good game']);
    expect(problems).toHaveLength(3);
  });

  it('explains when a drive is missing', async () => {
    const steam = await newFolder();
    await write(steam, 'steamapps/libraryfolders.vdf', libraryList([steam, `${steam}-unplugged`, '\\\\server\\games']));
    const { problems } = await scan(steam);
    expect(problems).toEqual([expect.stringContaining('isn’t on this PC'), expect.stringContaining('connect the drive')]);
  });

  it('never changes Steam’s files', async () => {
    const steam = await newFolder();
    await write(steam, 'steamapps/appmanifest_51.acf', manifest(51, 'Test game'));
    await scan(steam);
    expect(await readFile(`${steam}/steamapps/appmanifest_51.acf`, 'utf8')).toBe(manifest(51, 'Test game'));
  });

  it('only makes start addresses from plain numbers', () => {
    const steam = new SteamAdapter(async () => null);
    expect(steam.launchAddress('51')).toBe('steam://rungameid/51');
    for (const bad of ['', '0', '51/x', '51 -x', '../51']) expect(() => steam.launchAddress(bad)).toThrow();
  });
});
