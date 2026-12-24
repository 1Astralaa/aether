import { app, BrowserWindow, ipcMain, nativeTheme, protocol, safeStorage, session, shell, type IpcMainInvokeEvent } from 'electron';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { STORE_NAMES, type AccountCheck, type ActionResult, type AetherSettings, type GameDetails, type GameDownload, type LibraryScan, type StoreCheck, type StoreData, type StoreId, type StoreNews, type StorePage } from '../shared/home.js';
import { readThemeChoice, themeInUse } from '../shared/themes.js';
import { readZoom } from '../shared/zoom.js';
import { Accounts, type Vault } from './accounts.js';
import { tryOpenDatabase } from './database.js';
import { Downloads } from './downloads.js';
import { ART_SCHEME, Library } from './library.js';
import { isLocal } from './local-only.js';
import { ActivityLog } from './net/activity.js';
import { NetworkGate } from './net/gate.js';
import { News } from './news/news.js';
import { Settings } from './settings.js';
import { startProgram } from './start.js';
import { Pictures } from './shop/pictures.js';
import { LONGEST_SEARCH, Shop } from './shop/shop.js';
import type { StoreAdapter } from './stores/adapter.js';
import { EpicAdapter } from './stores/epic/index.js';
import { epicNews } from './stores/epic/news.js';
import { epicFeed } from './stores/epic/shop.js';
import { GogAdapter } from './stores/gog/index.js';
import { gogNews } from './stores/gog/news.js';
import { gogFeed } from './stores/gog/shop.js';
import { SteamAdapter } from './stores/steam/index.js';
import { steamNews } from './stores/steam/news.js';
import { steamFeed } from './stores/steam/shop.js';
import { XboxAdapter } from './stores/xbox/index.js';
import { xboxNews } from './stores/xbox/news.js';
import { xboxFeed } from './stores/xbox/shop.js';

const devUrl = app.isPackaged ? null : (process.env.AETHER_DEV_URL ?? null);
const page = path.join(__dirname, '../renderer/index.html');

// The window itself never connects, even when Aether is Online. Requests go through the network gate instead.
// Chromium has background connections of its own. Turn them off.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
// Going through a proxy would skip the resolver rule below, so don't use one.
app.commandLine.appendSwitch('no-proxy-server');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND , EXCLUDE 127.0.0.1');

protocol.registerSchemesAsPrivileged([{ scheme: ART_SCHEME, privileges: { standard: true, secure: true } }]);

// For testing against a copy of Steam's records. The finished app ignores it.
const testSteam = app.isPackaged ? undefined : process.env.AETHER_TEST_STEAM;
const adapters: StoreAdapter[] = [new SteamAdapter(testSteam ? async () => testSteam : undefined), new EpicAdapter(), new GogAdapter(), new XboxAdapter()];
const openAddress = (address: string) => shell.openExternal(address);
const downloads = new Downloads(adapters, openAddress);

/** Longer than any real key, so a mistaken paste is refused before anything reads it. */
const LONGEST_KEY = 200;

const windowsVault: Vault = {
  encrypt: (words) => safeStorage.encryptStringAsync(words),
  decrypt: async (bytes) => (await safeStorage.decryptStringAsync(bytes)).result,
};

let mainWindow: BrowserWindow | null = null;

const TITLE_BAR_HEIGHT = 34;

/** The parts of the window that Windows draws. Its buttons zoom with the page, so they never cover it. */
function windowFrame(settings: Settings) {
  const { bg, mute } = themeInUse(settings.theme, nativeTheme.shouldUseDarkColors);
  return { backgroundColor: bg, titleBarOverlay: { color: bg, symbolColor: mute, height: Math.round((TITLE_BAR_HEIGHT * settings.zoom) / 100) } };
}

function updateFrame(settings: Settings): void {
  if (!mainWindow) return;
  const { backgroundColor, titleBarOverlay } = windowFrame(settings);
  mainWindow.setBackgroundColor(backgroundColor);
  mainWindow.setTitleBarOverlay(titleBarOverlay);
}

function blockConnections(): void {
  const { defaultSession } = session;
  // Electron downloads a spelling dictionary at startup unless this is off.
  defaultSession.setSpellCheckerEnabled(false);
  defaultSession.setSpellCheckerLanguages([]);
  defaultSession.webRequest.onBeforeRequest((details, done) => {
    done({ cancel: !isLocal(details.url, devUrl) });
  });
  defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false));
}

/** Lets the interface show saved pictures without giving it any access to files. */
function serveArt(library: Library, shop: Shop, news: News): void {
  session.defaultSession.protocol.handle(ART_SCHEME, async (request) => {
    const file = library.artFile(request.url) ?? downloads.artFile(request.url) ?? (await shop.pictureFile(request.url)) ?? (await news.pictureFile(request.url));
    if (!file) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(file), { headers: { 'content-type': 'image/jpeg' } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

function assertFromAether(event: IpcMainInvokeEvent): void {
  if (!mainWindow || event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error('Request refused: it did not come from the Aether window.');
  }
}

function assertStore(store: unknown): asserts store is StoreId {
  if (typeof store !== 'string' || !Object.hasOwn(STORE_NAMES, store)) throw new TypeError('That is not a store Aether knows.');
}

interface Parts {
  settings: Settings;
  activity: ActivityLog;
  gate: NetworkGate;
  shop: Shop;
  news: News;
  accounts: Accounts;
  library: Library;
}

function handleRequests({ settings, activity, gate, shop, news, accounts, library }: Parts): void {
  ipcMain.handle('library:get', (event): Promise<LibraryScan> => {
    assertFromAether(event);
    return library.get();
  });
  ipcMain.handle('library:scan', (event): Promise<LibraryScan> => {
    assertFromAether(event);
    return library.scan();
  });
  ipcMain.handle('store:get', (event): Promise<StoreData | null> => {
    assertFromAether(event);
    return shop.get();
  });
  ipcMain.handle('store:load', (event, force: unknown): Promise<StoreCheck> => {
    assertFromAether(event);
    if (typeof force !== 'boolean') throw new TypeError('Force must be true or false.');
    return shop.load(force);
  });
  ipcMain.handle('store:more', (event, stores: unknown): Promise<StoreCheck> => {
    assertFromAether(event);
    if (!Array.isArray(stores) || stores.length > 4) throw new TypeError('Stores must be a short list.');
    stores.forEach(assertStore);
    return shop.more(stores);
  });
  ipcMain.handle('store:search', (event, words: unknown): Promise<StoreCheck> => {
    assertFromAether(event);
    if (typeof words !== 'string' || words.length > LONGEST_SEARCH) throw new TypeError('A search must be short text.');
    return shop.search(words);
  });
  ipcMain.handle('store:page', (event, gameId: unknown): Promise<StorePage> => {
    assertFromAether(event);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    return shop.page(gameId);
  });
  ipcMain.handle('store:elsewhere', (event, gameId: unknown): Promise<StoreCheck> => {
    assertFromAether(event);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    return shop.elsewhere(gameId);
  });
  ipcMain.handle('game:details', (event, gameId: unknown): Promise<GameDetails> => {
    assertFromAether(event);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    return library.details(gameId);
  });
  ipcMain.handle('game:play', (event, gameId: unknown, store: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    if (store !== null) assertStore(store);
    return library.play(gameId, store);
  });
  ipcMain.handle('game:install', (event, gameId: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    return library.install(gameId);
  });
  ipcMain.handle('downloads:get', async (event): Promise<GameDownload[]> => {
    assertFromAether(event);
    return (await downloads.get()).filter(({ store }) => !accounts.isHidden(store));
  });
  ipcMain.handle('downloads:open', (event, store: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    assertStore(store);
    return downloads.openPage(store);
  });
  ipcMain.handle('store:buy', (event, gameId: unknown, store: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    assertStore(store);
    return shop.buy(gameId, store);
  });
  ipcMain.handle('news:get', (event): StoreNews[] => {
    assertFromAether(event);
    return news.get();
  });
  ipcMain.handle('news:load', (event, force: unknown): Promise<StoreNews[]> => {
    assertFromAether(event);
    if (typeof force !== 'boolean') throw new TypeError('Force must be true or false.');
    return news.load(force);
  });
  ipcMain.handle('news:open-sale', (event, store: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    assertStore(store);
    return news.openSale(store);
  });
  ipcMain.handle('news:open-game', (event, store: unknown, gameId: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    assertStore(store);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    return news.openGame(store, gameId);
  });
  ipcMain.handle('settings:get', (event): AetherSettings => {
    assertFromAether(event);
    return { theme: settings.theme, zoom: settings.zoom, online: gate.online, activity: activity.list(), accounts: accounts.list() };
  });
  ipcMain.handle('settings:online', (event, online: unknown): ActionResult => {
    assertFromAether(event);
    if (typeof online !== 'boolean') throw new TypeError('Online must be true or false.');
    gate.setOnline(online);
    return settings.saveOnline(online);
  });
  ipcMain.handle('settings:theme', (event, value: unknown): ActionResult => {
    assertFromAether(event);
    const choice = readThemeChoice(value);
    if (!choice) throw new TypeError('That is not a theme Aether knows.');
    const result = settings.saveTheme(choice);
    updateFrame(settings);
    return result;
  });
  ipcMain.handle('settings:zoom', (event, value: unknown): ActionResult => {
    assertFromAether(event);
    const zoom = readZoom(value);
    if (!zoom) throw new TypeError('That is not a zoom Aether knows.');
    const result = settings.saveZoom(zoom);
    event.sender.setZoomFactor(zoom / 100);
    updateFrame(settings);
    return result;
  });
  ipcMain.handle('account:connect', async (event, store: unknown, key: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    assertStore(store);
    if (typeof key !== 'string' || key.length > LONGEST_KEY) throw new TypeError('A key must be short text.');
    const result = await accounts.connect(store, key);
    if (result.ok) await library.scanAgain();
    return result;
  });
  ipcMain.handle('account:disconnect', async (event, store: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    assertStore(store);
    const result = accounts.disconnect(store);
    await library.scanAgain();
    return result;
  });
  ipcMain.handle('account:show-installed', async (event, store: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    assertStore(store);
    const result = accounts.showInstalled(store);
    await library.scanAgain();
    return result;
  });
  ipcMain.handle('account:key-page', async (event, store: unknown): Promise<ActionResult> => {
    assertFromAether(event);
    assertStore(store);
    const page = adapters.find(({ id }) => id === store)?.account?.keyPage;
    if (!page) throw new TypeError('That store has no page for making a key.');
    try {
      await openAddress(page);
      return { ok: true, message: `Opened ${STORE_NAMES[store]}’s key page in your browser.` };
    } catch {
      return { ok: false, message: `The page didn’t open. In your browser, go to ${page}` };
    }
  });
  ipcMain.handle('account:refresh', async (event, force: unknown): Promise<AccountCheck> => {
    assertFromAether(event);
    if (typeof force !== 'boolean') throw new TypeError('Force must be true or false.');
    const result = await accounts.refresh(force);
    if (result.checked) await library.scanAgain();
    return result;
  });
}

function openWindow(settings: Settings): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'Aether',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    icon: path.join(app.getAppPath(), 'assets/icon.ico'),
    ...windowFrame(settings),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      zoomFactor: settings.zoom / 100,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  void (devUrl ? mainWindow.loadURL(devUrl) : mainWindow.loadFile(page));
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  void app.whenReady().then(() => {
    blockConnections();
    const db = tryOpenDatabase(path.join(app.getPath('userData'), 'aether.db'));
    const settings = new Settings(db);
    const activity = new ActivityLog(db);
    const gate = new NetworkGate(activity);
    gate.setOnline(settings.online);
    const accounts = new Accounts(db, gate, adapters, windowsVault);
    const library = new Library(adapters, openAddress, accounts, startProgram);
    const shop = new Shop(
      db,
      gate,
      [steamFeed, epicFeed, gogFeed, xboxFeed],
      new Pictures(path.join(app.getPath('userData'), 'store-pictures')),
      async () => (await library.get()).games,
      (address) => shell.openExternal(address),
    );
    const news = new News(db, gate, [steamNews, epicNews, gogNews, xboxNews], new Pictures(path.join(app.getPath('userData'), 'news-pictures')), openAddress);
    serveArt(library, shop, news);
    handleRequests({ settings, activity, gate, shop, news, accounts, library });
    openWindow(settings);
    nativeTheme.on('updated', () => updateFrame(settings));
  });
  app.on('window-all-closed', () => app.quit());
} else {
  app.quit();
}
