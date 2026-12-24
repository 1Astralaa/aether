import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Library } from '../src/main/library';
import { startProgram } from '../src/main/start';
import type { Program } from '../src/main/stores/adapter';
import { EpicAdapter } from '../src/main/stores/epic';
import { inside } from '../src/main/stores/files';
import { GogAdapter, splitOptions } from '../src/main/stores/gog';
import { SteamAdapter } from '../src/main/stores/steam';
import { attribute, familyName, XboxAdapter } from '../src/main/stores/xbox';
import { libraryList, manifest, newFolder, write } from './fixtures';

// Made-up records in each store's layout. None of this comes from a real PC.

const ITEM = 'a'.repeat(32);
const PICTURE = 'b'.repeat(32);

const installation = (over: object = {}) => ({
  installationId: 'one', complete: true, dir: '', platform: 'Windows', namespace: 'space', itemId: ITEM, artifactId: 'TestApp', launchExecutable: 'Bin/Game.exe', ...over,
});

async function epic(lines: (object | string)[], item: object | null = { title: 'Test Game®', categories: [{ path: 'games' }, { path: 'applications' }], mainGameItem: null, keyImages: [{ type: 'DieselGameBox', md5: PICTURE }] }) {
  const [current, dir] = [await newFolder(), await newFolder()];
  await write(dir, 'Bin/Game.exe', '');
  await write(current, 'installations.jsonl', [{ version: 1, entries: lines.length }, ...lines.map((line) => (typeof line === 'string' ? line : { ...line, ...('dir' in line && line.dir === '' ? { dir } : {}) }))]
    .map((line) => (typeof line === 'string' ? line : JSON.stringify(line)))
    .join('\n'));
  if (item) await write(current, 'cache/prod/catalog-cache.json', JSON.stringify({ items: { [ITEM]: { item } } }));
  await write(current, `images/${PICTURE}.jpg`, '');
  return { current, dir, adapter: new EpicAdapter({ current, older: null }) };
}

describe('Epic’s new launcher', () => {
  it('finds a game with its name and picture, and starts it through Epic', async () => {
    const { adapter, current } = await epic([installation()]);
    const { found, games, problems } = await adapter.scan();
    expect([found, problems]).toEqual([true, []]);
    expect(games).toMatchObject([{ storeId: 'TestApp', name: 'Test Game®', kind: 'game', coverFile: path.join(current, 'images', `${PICTURE}.jpg`) }]);
    expect(adapter.launchAddress('TestApp')).toBe(`com.epicgames.launcher://apps/space%3A${ITEM}%3ATestApp?action=launch&silent=true`);
    expect(() => adapter.launchAddress('Other')).toThrow();
  });
  it('uses the last line about a game, and keeps one that is being updated', async () => {
    const { adapter } = await epic([installation({ artifactId: 'Old' }), installation({ complete: false })]);
    expect((await adapter.scan()).games.map(({ storeId }) => storeId)).toEqual(['TestApp']);
  });
  it.each([
    ['an add-on', { parentInstallationId: 'two' }],
    ['a removed game', { launchExecutable: 'Bin/Gone.exe' }],
    ['a program outside the game’s folder', { launchExecutable: '../../Game.exe' }],
    ['a network folder', { dir: '//server/game' }],
    ['a name that isn’t safe in an address', { artifactId: 'App?action=other' }],
    ['a missing name', { itemId: null }],
  ])('leaves out %s', async (_name, over) => {
    const { adapter } = await epic([installation(over)]);
    expect((await adapter.scan()).games).toEqual([]);
  });
  it('names a game after its folder if Epic’s catalogue is missing', async () => {
    const { adapter, dir } = await epic([installation()], null);
    expect((await adapter.scan()).games[0]).toMatchObject({ name: path.basename(dir), coverFile: null });
  });
  it('lists Unreal Engine as an app', async () => {
    const { adapter } = await epic([installation()], { title: 'Engine', categories: [{ path: 'engines' }] });
    expect((await adapter.scan()).games[0]!.kind).toBe('app');
  });
  it('keeps what it can from a damaged list, and says so', async () => {
    const { adapter } = await epic([installation(), '{"installationId": "tw']);
    const { games, problems } = await adapter.scan();
    expect(games).toHaveLength(1);
    expect(problems).toEqual([expect.stringContaining('damaged')]);
  });
  it('says so when Epic isn’t there', async () => {
    const nowhere = path.join(await newFolder(), 'nothing');
    expect(await new EpicAdapter({ current: nowhere, older: nowhere }).scan()).toEqual({ found: false, games: [], problems: [] });
  });
});

it('reads Epic’s older launcher, without add-ons, unfinished or damaged ones', async () => {
  const [older, dir] = [await newFolder(), await newFolder()];
  await write(dir, 'Game.exe', '');
  const item = (over: object) => JSON.stringify({ AppName: 'App', CatalogNamespace: 'space', CatalogItemId: ITEM, DisplayName: 'Older game', InstallLocation: dir, LaunchExecutable: 'Game.exe', InstallSize: 5, AppCategories: ['games'], ...over });
  await write(older, 'a.item', item({}));
  await write(older, 'b.item', item({ AppName: 'Extra', MainGameAppName: 'App' }));
  await write(older, 'c.item', item({ AppName: 'Partial', bIsIncompleteInstall: true }));
  await write(older, 'd.item', 'nonsense');
  const { games, problems } = await new EpicAdapter({ current: null, older }).scan();
  expect(games).toMatchObject([{ storeId: 'App', name: 'Older game', sizeBytes: 5 }]);
  expect(problems).toEqual([expect.stringContaining('d.item')]);
});

const gogKey = (id: string, values: Record<string, string>) =>
  `HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\${id}\r\n${Object.entries(values).map(([name, value]) => `    ${name}    REG_SZ    ${value}\r\n`).join('')}\r\n`;

describe('GOG', () => {
  it('finds games and starts them without GOG Galaxy', async () => {
    const dir = await newFolder();
    await write(dir, 'bin/Game.exe', '');
    await write(dir, 'goggame-12.info', JSON.stringify({
      gameId: '12', name: 'Test game',
      playTasks: [{ type: 'URLTask', link: 'https://example.com' }, { type: 'FileTask', path: 'other.exe' }, { type: 'FileTask', isPrimary: true, path: 'bin\\Game.exe', workingDir: 'bin', arguments: '-mode "two words"' }],
    }));
    const adapter = new GogAdapter(async () => gogKey('12', { gameID: '12', gameName: 'Test game', path: dir }) + gogKey('13', { gameID: '13', gameName: 'Add-on', path: dir, dependsOn: '12' }));
    expect((await adapter.scan()).games).toMatchObject([{ storeId: '12', name: 'Test game' }]);
    expect(adapter.program('12')).toEqual({ file: path.join(dir, 'bin', 'Game.exe'), options: ['-mode', 'two words'], folder: path.join(dir, 'bin') });
    expect(() => adapter.program('13')).toThrow();
  });
  it('uses the registry if the game’s own file is damaged', async () => {
    const dir = await newFolder();
    await write(dir, 'Game.exe', '');
    await write(dir, 'goggame-12.info', 'nonsense');
    const adapter = new GogAdapter(async () => gogKey('12', { gameName: 'Test game', path: dir, exe: path.join(dir, 'Game.exe') }));
    expect((await adapter.scan()).games).toMatchObject([{ name: 'Test game' }]);
    expect(adapter.program('12').options).toEqual([]);
  });
  it('skips a game that points outside its folder, and says so', async () => {
    const dir = await newFolder();
    await write(dir, 'goggame-12.info', JSON.stringify({ playTasks: [{ type: 'FileTask', path: '../../evil.exe' }] }));
    const { games, problems } = await new GogAdapter(async () => gogKey('12', { gameName: 'Test game', path: dir })).scan();
    expect(games).toEqual([]);
    expect(problems).toEqual([expect.stringContaining('Test game')]);
  });
  it('says so when there are none', async () => {
    expect(await new GogAdapter(async () => null).scan()).toEqual({ found: false, games: [], problems: [] });
  });
  it('splits options without a shell', () => {
    expect(splitOptions(' -a  "b c" --d="e f" & calc')).toEqual(['-a', 'b c', '--d=e f', '&', 'calc']);
  });
});

describe('Xbox', () => {
  const FULL = 'Maker.TestGameTwo_1.2.0.0_x64__0123456789abc';
  const pack = (name: string, dir: string) => `HKEY_CURRENT_USER\\Software\\Packages\\${name}\r\n    PackageRootFolder    REG_SZ    ${dir}\r\n\r\n`;
  const config = (name: string) => `<?xml version="1.0"?><Game><Identity Name="Maker.TestGameTwo"/><ExecutableList><Executable Name="a.exe" Id="Game"/></ExecutableList>\n<ShellVisuals DefaultDisplayName="${name}"\n SplashScreenImage="Splash.png"/></Game>`;

  it('finds games among Windows’ apps, and opens them by name', async () => {
    const [dir, other] = [await newFolder(), await newFolder()];
    await write(dir, 'MicrosoftGame.config', config('Salt &amp; Test'));
    await write(dir, 'AppxManifest.xml', '<Package><Applications><Application Id="Game" Executable="a.exe"></Application></Applications></Package>');
    await write(dir, 'Splash.png', '');
    const adapter = new XboxAdapter(async () => pack(FULL, dir) + pack('Some.Calculator_1.0.0.0_x64__0123456789abc', other));
    const { games, problems } = await adapter.scan();
    expect(problems).toEqual([]);
    expect(games).toMatchObject([{ storeId: 'Maker.TestGameTwo_0123456789abc', name: 'Salt & Test', coverFile: path.join(dir, 'Splash.png') }]);
    const { file, options } = adapter.program(games[0]!.storeId);
    expect(path.basename(file)).toBe('explorer.exe');
    expect(options).toEqual(['shell:AppsFolder\\Maker.TestGameTwo_0123456789abc!Game']);
  });
  it('works out a name when Windows keeps it elsewhere', async () => {
    const dir = await newFolder();
    await write(dir, 'MicrosoftGame.config', config('ms-resource:Name'));
    await write(dir, 'AppxManifest.xml', '<Application Id="Game" />');
    expect((await new XboxAdapter(async () => pack(FULL, dir)).scan()).games[0]!.name).toBe('Test Game Two');
  });
  it('refuses an app name that isn’t safe, and says so', async () => {
    const dir = await newFolder();
    await write(dir, 'MicrosoftGame.config', config('Test'));
    await write(dir, 'AppxManifest.xml', '<Application Id="Game &quot; calc" />');
    expect(await new XboxAdapter(async () => pack(FULL, dir)).scan()).toMatchObject({ games: [], problems: [expect.stringContaining('Test Game Two')] });
  });
  it('reads names and values strictly', () => {
    expect(familyName(FULL)).toBe('Maker.TestGameTwo_0123456789abc');
    expect(familyName('App')).toBeNull();
    expect(attribute("<A B='1'/>", 'A', 'B')).toBe('1');
    expect(attribute('<A C="1"/>', 'A', 'B')).toBeNull();
  });
});

it('only follows a record to files inside the game’s own folder', () => {
  expect(inside('/games/one', 'bin\\a.exe')).toBe(path.join('/games/one', 'bin', 'a.exe'));
  for (const bad of ['', '.', '..', '../two/a.exe', '/etc/passwd']) expect(inside('/games/one', bad)).toBeNull();
});

describe('one game from two stores', () => {
  async function setUp() {
    const steam = await newFolder();
    await write(steam, 'steamapps/libraryfolders.vdf', libraryList([steam]));
    await write(steam, 'steamapps/appmanifest_20.acf', manifest(20, 'Test Game'));
    await write(steam, 'steamapps/appmanifest_30.acf', manifest(30, 'Test Game 2'));
    const { adapter } = await epic([installation()]);
    const dir = await newFolder();
    await write(dir, 'Game.exe', '');
    const gog = new GogAdapter(async () => gogKey('12', { gameName: 'Another', path: dir, exe: 'Game.exe' }));
    const opened: string[] = [];
    const started: Program[] = [];
    const library = new Library([new SteamAdapter(async () => steam), adapter, gog], async (address) => void opened.push(address), undefined, async (program) => void started.push(program));
    return { library, opened, started };
  }

  it('is one card, and other games stay apart', async () => {
    const { library } = await setUp();
    const { games } = await library.scan();
    expect(games.map(({ id, name, stores, installedFrom }) => ({ id, name, stores, installedFrom }))).toEqual([
      { id: 'steam:20', name: 'Test Game', stores: ['steam', 'epic'], installedFrom: ['steam', 'epic'] },
      { id: 'steam:30', name: 'Test Game 2', stores: ['steam'], installedFrom: ['steam'] },
      { id: 'gog:12', name: 'Another', stores: ['gog'], installedFrom: ['gog'] },
    ]);
    // Only Epic has a picture for it.
    expect(library.artFile(games[0]!.cover!)).toContain(PICTURE);
  });
  it('starts from the store that was picked', async () => {
    const { library, opened, started } = await setUp();
    await library.scan();
    await library.play('steam:20');
    await library.play('steam:20', 'epic');
    expect((await library.play('steam:20', 'gog')).ok).toBe(false);
    expect(opened).toEqual(['steam://rungameid/20', expect.stringContaining('com.epicgames.launcher://')]);
    expect((await library.play('gog:12')).ok).toBe(true);
    expect(started).toMatchObject([{ options: [] }]);
  });
});

it('starts a program, and says when it can’t', async () => {
  await startProgram({ file: process.execPath, options: ['--version'], folder: null });
  await expect(startProgram({ file: '/no/such/program', options: [], folder: null })).rejects.toThrow();
});
