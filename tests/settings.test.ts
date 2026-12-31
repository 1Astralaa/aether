import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { tryOpenDatabase } from '../src/main/database';
import { Settings } from '../src/main/settings';
import { activityTime, groupActivity, lastCheckedLine, pageBeside, settingsNote, SETTINGS_PAGES, storeStatus, updateLine } from '../src/renderer/lib/settings';
import type { AetherSettings, LibraryScan, StoreAccount, UpdateState } from '../src/shared/home';
import { DEFAULT_THEME, matchWindows, pickTheme, readThemeChoice, themeInUse, THEMES, type ThemeChoice } from '../src/shared/themes';
import { newFolder } from './fixtures';

const theme = (id: string) => THEMES.find((one) => one.id === id)!;
const openSettings = (file: string) => new Settings(tryOpenDatabase(file));
const newFile = async () => path.join(await newFolder(), 'aether.db');

describe('remembering the theme', () => {
  const ocean: ThemeChoice = { matchWindows: true, theme: 'ocean', dark: 'ocean', light: 'mist' };

  it('starts as Dark, then keeps the last choice after closing', async () => {
    const file = await newFile();
    const first = openSettings(file);
    expect(first.theme).toEqual(DEFAULT_THEME);
    first.saveTheme(pickTheme(DEFAULT_THEME, theme('rose')));
    expect(first.saveTheme(ocean)).toEqual({ ok: true, message: '' });
    expect(openSettings(file).theme).toEqual(ocean);
  });
  it('uses Dark if the saved choice makes no sense', async () => {
    const file = await newFile();
    openSettings(file).saveTheme(ocean);
    const db = new DatabaseSync(file);
    for (const value of ['not json', 'null', '{"theme":"neon"}']) {
      db.prepare('UPDATE setting SET value = ?').run(value);
      expect(openSettings(file).theme).toEqual(DEFAULT_THEME);
    }
    db.close();
  });
  it('leaves a damaged database alone and says the choice won’t last', async () => {
    const file = await newFile();
    const damaged = 'This is not a database. '.repeat(100);
    await writeFile(file, damaged);
    const settings = openSettings(file);
    expect(settings.saveTheme(ocean)).toEqual({ ok: false, message: expect.stringContaining('couldn’t save') });
    expect(settings.theme).toEqual(ocean);
    expect(await readFile(file, 'utf8')).toBe(damaged);
  });
  it('keeps the theme when an older database is brought up to date', async () => {
    const file = await newFile();
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT; PRAGMA user_version = 1');
    db.prepare('INSERT INTO setting VALUES (?, ?)').run('theme', JSON.stringify(ocean));
    db.close();
    expect(openSettings(file).theme).toEqual(ocean);
  });
  it('leaves a database from a newer Aether alone', async () => {
    const file = await newFile();
    openSettings(file).saveTheme(ocean);
    const db = new DatabaseSync(file);
    db.exec('PRAGMA user_version = 999');
    db.close();
    expect(openSettings(file).saveTheme(DEFAULT_THEME).ok).toBe(false);
  });
});

describe('themes', () => {
  it('refuses choices that aren’t real themes', () => {
    expect(readThemeChoice(DEFAULT_THEME)).toEqual(DEFAULT_THEME);
    for (const bad of [null, 'dark', {}, { ...DEFAULT_THEME, theme: 'neon' }, { ...DEFAULT_THEME, dark: 'light' }, { ...DEFAULT_THEME, matchWindows: 1 }]) {
      expect(readThemeChoice(bad)).toBeNull();
    }
  });
  it('follows Windows only when asked to', () => {
    const choice = pickTheme(pickTheme(DEFAULT_THEME, theme('paper')), theme('plum'));
    expect(themeInUse(choice, false).id).toBe('plum');
    const matching = matchWindows(choice, true, true);
    expect(themeInUse(matching, true).id).toBe('plum');
    expect(themeInUse(matching, false).id).toBe('paper');
    // Turning it off keeps what is on screen.
    expect(themeInUse(matchWindows(matching, false, false), true).id).toBe('paper');
  });
  it('gives the window the same colours as the page', () => {
    const css = readFileSync('src/renderer/styles/themes.css', 'utf8');
    for (const { id, bg, mute, kind } of THEMES) {
      const rule = css.split('\n').find((line) => line.startsWith(`[data-theme="${id}"]`));
      expect(rule).toContain(`--bg: ${bg};`);
      expect(rule).toContain(`--mute: ${mute};`);
      expect(rule).toContain(`color-scheme: ${kind};`);
    }
  });
});

describe('wording', () => {
  it('adds the day to older activity', () => {
    const now = new Date(2026, 11, 24, 18, 0);
    expect(activityTime(new Date(2026, 11, 24, 9, 5).toISOString(), now)).toBe('09:05');
    expect(activityTime(new Date(2026, 11, 23, 9, 5).toISOString(), now)).toBe('Yesterday, 09:05');
  });
  it('says honestly what Aether knows about a store', () => {
    const scan: LibraryScan = { games: [], storesChecked: ['steam', 'gog'], storesFound: ['steam'], storesHidden: [], problems: [], scannedAt: '' };
    const now = new Date(2026, 11, 24, 18, 0);
    const line = (store: StoreAccount['store'], over: Partial<StoreAccount> = {}) => storeStatus({ store, state: 'ready', checkedAt: null, problem: null, ...over }, scan, now);
    expect(line('steam')).toBe('0 games installed');
    expect(line('gog')).toBe('Not found on this PC');
    expect(line('epic', { state: 'unavailable' })).toBe('Aether can’t find Epic games yet');
    expect(storeStatus({ store: 'steam', state: 'unavailable', checkedAt: null, problem: null }, { ...scan, storesWhole: ['steam'] }, now)).toBe('0 games, 0 installed. From Steam’s own list on this PC.');
    expect(line('steam', { state: 'hidden' })).toBe('Disconnected, so its games are hidden');
    expect(line('steam', { state: 'connected', checkedAt: new Date(2026, 11, 24, 9, 5).toISOString() })).toBe('0 games, 0 installed. Checked today at 09:05.');
  });
});

it('starts Online, and stays Offline once the owner chooses that', async () => {
  const file = await newFile();
  const first = openSettings(file);
  expect(first.online).toBe(true);
  first.saveOnline(false);
  expect(openSettings(file).online).toBe(false);
  first.saveOnline(true);
  expect(openSettings(file).online).toBe(true);
});

describe('the pages of Settings', () => {
  const update: UpdateState = { possible: true, build: 7, onOpening: false, checkedAt: null, retryAt: null, available: null, step: 'none', percent: 0, problem: null };
  const settings: AetherSettings = { theme: DEFAULT_THEME, zoom: 125, online: true, activity: [], accounts: [], popups: { show: true, sound: false }, overlay: { show: true, shortcut: 'Alt+O', taken: false } };

  it('goes round again after the last, and skips any this copy doesn’t have', () => {
    expect(pageBeside(['stores', 'themes', 'activity'], 'themes', 1)).toBe('activity');
    expect(pageBeside(['stores', 'themes', 'activity'], 'activity', 1)).toBe('stores');
    expect(pageBeside(['stores', 'themes', 'activity'], 'stores', -1)).toBe('activity');
  });
  it('says how each is set now', () => {
    const note = (page: (typeof SETTINGS_PAGES)[number]['id'], over: Partial<AetherSettings> = {}, state = update) => settingsNote(page, { ...settings, ...over }, state, 'Dark');
    expect(note('stores')).toBe('None connected');
    expect(note('stores', { accounts: [{ store: 'steam', state: 'connected', checkedAt: null, problem: null }] })).toBe('Steam connected');
    expect(note('themes')).toBe('Dark. Zoom 125%');
    expect(note('achievements')).toBe('Pop-ups on, without sound');
    expect(note('achievements', { popups: { show: false, sound: true } })).toBe('Pop-ups off');
    expect(note('overlay')).toBe('On. Press Alt+O in a game');
    expect(note('overlay', { overlay: { show: true, shortcut: 'Alt+O', taken: true } })).toBe('Another program is using Alt+O');
    expect(note('tray', { stayInTray: true })).toBe('Aether keeps running when you close it');
    expect(note('tray', { stayInTray: false })).toBe('Closing Aether stops it completely');
    expect(note('updates', {}, { ...update, available: 'v0.46' })).toBe('v0.46 is ready to install');
  });
  it('has the names that the Windows test looks for', () => {
    const script = readFileSync('.github/rehearse-update.ps1', 'utf8');
    const used = [...script.matchAll(/^Open-Settings '([^']+)'/gm)].map(([, name]) => name);
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(SETTINGS_PAGES.map((page) => page.name)).toContain(name);
  });
});

describe('what Settings says about updates', () => {
  const now = new Date('2026-12-25T12:00:00');
  const state: UpdateState = { possible: true, build: 7, onOpening: false, checkedAt: null, retryAt: null, available: null, step: 'none', percent: 0, problem: null };

  it('says whether there is one', () => {
    expect(updateLine(state, now)).toBe('Build 7. Not checked yet.');
    expect(updateLine({ ...state, checkedAt: new Date('2026-12-25T11:05:00').toISOString() }, now)).toBe('Build 7. Up to date.');
    expect(updateLine({ ...state, available: 'v0.16' }, now)).toBe('Build 7. v0.16 is ready to install.');
  });
  it('says when it last checked, even with an update waiting', () => {
    expect(lastCheckedLine(state, now)).toBe('Last checked: not since Aether opened');
    expect(lastCheckedLine({ ...state, available: 'v0.16', checkedAt: new Date('2026-12-25T11:05:00').toISOString() }, now)).toBe('Last checked: today at 11:05');
  });
  it('says when it will try again', () => {
    const retryAt = new Date('2026-12-25T12:25:00').toISOString();
    expect(updateLine({ ...state, problem: 'Too often.', retryAt }, now)).toBe('Build 7. Too often. Aether will check again by itself today at 12:25.');
  });
  it('says what went wrong', () => {
    expect(updateLine({ ...state, available: 'v0.16', problem: 'The last update didn’t finish.' }, now)).toBe('Build 7. The last update didn’t finish. v0.16 is ready to install.');
    expect(updateLine({ ...state, problem: 'GitHub didn’t answer. Try again later.' }, now)).toBe('Build 7. GitHub didn’t answer. Try again later.');
    expect(updateLine({ ...state, possible: false }, now)).toContain('can’t update itself');
  });
});

it('shows a day of update checks as one line, with the engine’s own words', () => {
  const reason = 'Checked for an update to Aether';
  expect(readFileSync('src-tauri/core/src/update.rs', 'utf8')).toContain(`"${reason}"`);
  const entry = (id: number, at: string, why = reason) => ({ id, at, reason: why, address: 'api.github.com', failed: false });
  const activity = [entry(4, '2026-12-25T12:20:00.000Z'), entry(3, '2026-12-25T12:15:00.000Z', 'Checked prices'), entry(2, '2026-12-25T12:10:00.000Z'), entry(1, '2026-12-24T12:00:00.000Z')];
  expect(groupActivity(activity).map(({ id, times }) => [id, times])).toEqual([[4, 2], [3, 1], [1, 1]]);
});
