import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Accounts, KEEP_FOR, TRY_AGAIN, type Vault } from '../src/main/accounts';
import { openDatabase } from '../src/main/database';
import { Library } from '../src/main/library';
import { ActivityLog } from '../src/main/net/activity';
import { NetworkGate } from '../src/main/net/gate';
import { SteamAdapter } from '../src/main/stores/steam/index';
import { appInfoFile, appInfoName, libraryList, localConfig, manifest, newFolder, write } from './fixtures';

// Made up. No real key or account is used here.
const KEY = '0123456789ABCDEF0123456789ABCDEF';
const STEAM_ID = '76561197960265738';

/** Turns words round, so a test can tell whether they were saved as they are. */
const vault: Vault = {
  encrypt: async (words) => Buffer.from([...words].reverse().join('')),
  decrypt: async (bytes) => [...bytes.toString()].reverse().join(''),
};

const answer = (games: object[]) => Response.json({ response: { game_count: games.length, games } });
const GAMES = [
  { appid: 20, name: 'Installed one', playtime_forever: 500, rtime_last_played: 1766000000 },
  { appid: 30, name: 'Not installed', playtime_forever: 90, playtime_2weeks: 30, rtime_last_played: 1766000000 },
  { appid: 40, name: 'An old one', playtime_forever: 60, rtime_last_played: 86400 },
  { appid: 50, name: 'A tool', playtime_forever: 0 },
];

async function setUp(over: { vault?: Vault; signedIn?: boolean } = {}) {
  const steam = await newFolder();
  await write(steam, 'steamapps/libraryfolders.vdf', libraryList([steam]));
  await write(steam, 'steamapps/appmanifest_20.acf', manifest(20, 'Installed one'));
  await write(steam, appInfoName(50), appInfoFile([{ appId: 50, type: 'Tool' }]));
  if (over.signedIn !== false) await write(steam, 'userdata/10/config/localconfig.vdf', localConfig({ 20: { Playtime: '700', LastPlayed: '1766100000' } }));
  const file = path.join(await newFolder(), 'aether.db');
  const db = openDatabase(file);
  const activity = new ActivityLog(db);
  const send = vi.fn(async (_url: URL, _options: RequestInit) => answer(GAMES));
  const gate = new NetworkGate(activity, send);
  gate.setOnline(true);
  let time = Date.parse('2026-12-24T12:00:00Z');
  const adapters = [new SteamAdapter(async () => steam)];
  const accounts = new Accounts(db, gate, adapters, over.vault ?? vault, () => time);
  const opened: string[] = [];
  const library = new Library(adapters, async (address) => void opened.push(address), accounts);
  return { file, db, activity, send, gate, accounts, library, opened, wait: (ms: number) => (time += ms) };
}

const steamState = (accounts: Accounts) => accounts.list().find(({ store }) => store === 'steam')!;

describe('connecting Steam', () => {
  it('shows games that aren’t installed next to the ones that are, each once', async () => {
    const { accounts, library } = await setUp();
    expect((await library.scan()).games.map(({ name }) => name)).toEqual(['Installed one']);
    expect(await accounts.connect('steam', ` ${KEY.toLowerCase()}\n`)).toEqual({ ok: true, message: 'Steam is connected. 4 games found in your account.' });
    const { games } = await library.scan();
    expect(games.map(({ name, installed, minutesPlayed }) => [name, installed, minutesPlayed])).toEqual([
      // This PC's own record is newer than the account's.
      ['Installed one', true, 700],
      ['Not installed', false, 90],
      ['An old one', false, 60],
    ]);
    // Steam gives 1970 for games played before it kept dates.
    expect(games[2]!.lastPlayed).toBeNull();
    expect(games[1]!.minutesTwoWeeks).toBe(30);
  });

  it('sends the key only to Steam, in a header, and never shows or saves it as it is', async () => {
    const { accounts, activity, send, file, db } = await setUp();
    await accounts.connect('steam', KEY);
    const [url, options] = send.mock.calls[0]!;
    expect(url.host).toBe('api.steampowered.com');
    expect(url.searchParams.get('steamid')).toBe(STEAM_ID);
    expect(url.href).not.toContain(KEY);
    expect(options.headers).toEqual({ 'x-webapi-key': KEY });
    expect(activity.list()).toMatchObject([{ reason: 'Checked your Steam games', address: 'api.steampowered.com' }]);
    expect(JSON.stringify([activity.list(), accounts.list()])).not.toContain(KEY);
    db.close();
    expect((await readFile(file)).includes(KEY)).toBe(false);
  });

  it('refuses something that can’t be a key without connecting or repeating it', async () => {
    const { accounts, send } = await setUp();
    const { ok, message } = await accounts.connect('steam', 'my-password-123');
    expect(ok).toBe(false);
    expect(message).not.toContain('my-password');
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['a refused key', () => new Response('no', { status: 401 }), 'didn’t accept'],
    ['too many requests', () => new Response('no', { status: 429 }), 'slow down'],
    ['a fault at Steam', () => new Response('no', { status: 500 }), 'Try again later'],
    ['a private or different account', () => Response.json({ response: {} }), 'same account'],
    ['nonsense', () => new Response('<html>'), 'didn’t share'],
  ])('explains %s and saves nothing', async (_name, reply, words) => {
    const { accounts, send } = await setUp();
    send.mockImplementation(async () => reply());
    expect(await accounts.connect('steam', KEY)).toEqual({ ok: false, message: expect.stringContaining(words) });
    expect(steamState(accounts).state).toBe('ready');
  });

  it('accepts an account with no games', async () => {
    const { accounts, send } = await setUp();
    send.mockImplementation(async () => answer([]));
    expect((await accounts.connect('steam', KEY)).ok).toBe(true);
  });

  it('skips damaged entries', async () => {
    const { accounts, send } = await setUp();
    send.mockImplementation(async () => answer([{ appid: 'x', name: 'Bad' }, { appid: 30 }, { appid: -1, name: 'Bad' }, null as never, { appid: 31, name: 'Good', playtime_forever: 'lots' }]));
    await accounts.connect('steam', KEY);
    expect(accounts.owned('steam')).toEqual([{ storeId: '31', name: 'Good', minutesPlayed: null, minutesTwoWeeks: null, lastPlayed: null }]);
  });

  it('saves nothing if Windows can’t encrypt the key', async () => {
    const { accounts } = await setUp({ vault: { ...vault, encrypt: async () => Promise.reject(new Error(KEY)) } });
    const { ok, message } = await accounts.connect('steam', KEY);
    expect(ok).toBe(false);
    expect(message).not.toContain(KEY);
    expect(steamState(accounts).state).toBe('ready');
  });

  it('asks the owner to sign in to Steam if nobody has', async () => {
    const { accounts, send } = await setUp({ signedIn: false });
    expect((await accounts.connect('steam', KEY)).message).toContain('Open Steam');
    expect(send).not.toHaveBeenCalled();
  });

  it('has no way to connect the other stores', async () => {
    const { accounts } = await setUp();
    expect((await accounts.connect('epic', KEY)).ok).toBe(false);
    expect(accounts.list().map(({ state }) => state)).toEqual(['ready', 'unavailable', 'unavailable', 'unavailable']);
  });
});

describe('while Offline', () => {
  it('makes no request, and still shows the saved list', async () => {
    const { accounts, library, gate, send } = await setUp();
    await accounts.connect('steam', KEY);
    gate.setOnline(false);
    send.mockClear();
    expect((await accounts.connect('steam', KEY)).message).toContain('Offline');
    expect(await accounts.refresh(true)).toMatchObject({ checked: false, ok: true });
    expect(send).not.toHaveBeenCalled();
    expect((await library.scan()).games).toHaveLength(3);
  });
});

describe('checking again', () => {
  it('waits a few hours, unless the owner asks', async () => {
    const { accounts, send, wait } = await setUp();
    await accounts.connect('steam', KEY);
    expect((await accounts.refresh(false)).checked).toBe(false);
    expect((await accounts.refresh(true)).checked).toBe(true);
    wait(KEEP_FOR);
    expect((await accounts.refresh(false)).checked).toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('keeps the old list when Steam fails, and leaves it alone for a while', async () => {
    const { accounts, send, wait } = await setUp();
    await accounts.connect('steam', KEY);
    wait(KEEP_FOR);
    send.mockImplementation(async () => Promise.reject(new Error(`failed with ${KEY}`)));
    await accounts.refresh(false);
    expect(steamState(accounts)).toMatchObject({ state: 'connected', problem: expect.stringContaining('couldn’t be reached') });
    expect(steamState(accounts).problem).not.toContain(KEY);
    expect(accounts.owned('steam')).toHaveLength(4);
    await accounts.refresh(false);
    expect(send).toHaveBeenCalledTimes(2);
    wait(TRY_AGAIN);
    send.mockImplementation(async () => answer(GAMES));
    await accounts.refresh(false);
    expect(steamState(accounts).problem).toBeNull();
  });
});

describe('disconnecting Steam', () => {
  it('deletes the key and list, hides every Steam game, and can bring back the installed ones', async () => {
    const { accounts, library, db, opened } = await setUp();
    await accounts.connect('steam', KEY);
    expect(accounts.disconnect('steam').ok).toBe(true);
    expect(db.prepare('SELECT (SELECT count(*) FROM account) + (SELECT count(*) FROM owned) AS n').get()!.n).toBe(0);
    expect(await library.scan()).toMatchObject({ games: [], storesHidden: ['steam'] });
    accounts.showInstalled('steam');
    expect((await library.scan()).games.map(({ name }) => name)).toEqual(['Installed one']);
    expect(opened).toEqual([]);
  });

  it('stays disconnected if a check was still running', async () => {
    const { accounts, send } = await setUp();
    await accounts.connect('steam', KEY);
    let reply = (_: Response) => {};
    send.mockImplementation(() => new Promise<Response>((done) => (reply = done)));
    const check = accounts.refresh(true);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    accounts.disconnect('steam');
    reply(answer(GAMES));
    await check;
    expect(accounts.owned('steam')).toEqual([]);
    expect(steamState(accounts).state).toBe('hidden');
  });
});

it('installs only owned games that aren’t installed, and plays only ones that are', async () => {
  const { accounts, library, opened } = await setUp();
  await accounts.connect('steam', KEY);
  await library.scan();
  expect((await library.install('steam:30')).ok).toBe(true);
  expect((await library.install('steam:20')).ok).toBe(false);
  expect((await library.install('steam:999')).ok).toBe(false);
  expect((await library.play('steam:30')).ok).toBe(false);
  expect((await library.play('steam:20')).ok).toBe(true);
  expect(opened).toEqual(['steam://install/30', 'steam://rungameid/20']);
});
