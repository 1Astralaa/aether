import { app, BrowserWindow, ipcMain, session, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import type { HomeData, PlayResult } from '../shared/home.js';
import { isLocal } from './local-only.js';

const devUrl = app.isPackaged ? null : (process.env.AETHER_DEV_URL ?? null);
const page = path.join(__dirname, '../renderer/index.html');

// Chromium has background connections of its own. Turn them off.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
// Going through a proxy would skip the resolver rule below, so don't use one.
app.commandLine.appendSwitch('no-proxy-server');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND , EXCLUDE 127.0.0.1');

let mainWindow: BrowserWindow | null = null;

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

function assertFromAether(event: IpcMainInvokeEvent): void {
  if (!mainWindow || event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error('Request refused: it did not come from the Aether window.');
  }
}

function handleRequests(): void {
  ipcMain.handle('home:get', (event): HomeData => {
    assertFromAether(event);
    // Finding games and checking prices aren't built yet.
    return { library: null, store: null };
  });
  ipcMain.handle('game:play', (event, gameId: unknown): PlayResult => {
    assertFromAether(event);
    if (typeof gameId !== 'string') throw new TypeError('A game id must be text.');
    return { ok: false, message: 'Aether can’t start games yet.' };
  });
}

function openWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'Aether',
    backgroundColor: '#181818',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#181818', symbolColor: '#ababab', height: 34 },
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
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
    handleRequests();
    openWindow();
  });
  app.on('window-all-closed', () => app.quit());
} else {
  app.quit();
}
