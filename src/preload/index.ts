import { contextBridge, ipcRenderer } from 'electron';
import type { AetherBridge } from '../shared/home.js';

const bridge: AetherBridge = {
  getLibrary: () => ipcRenderer.invoke('library:get'),
  scan: () => ipcRenderer.invoke('library:scan'),
  getDetails: (gameId) => ipcRenderer.invoke('game:details', gameId),
  getStore: () => ipcRenderer.invoke('store:get'),
  loadStore: (force) => ipcRenderer.invoke('store:load', force),
  moreFromStore: (stores) => ipcRenderer.invoke('store:more', stores),
  searchStores: (words) => ipcRenderer.invoke('store:search', words),
  getStorePage: (gameId) => ipcRenderer.invoke('store:page', gameId),
  findElsewhere: (gameId) => ipcRenderer.invoke('store:elsewhere', gameId),
  play: (gameId, store) => ipcRenderer.invoke('game:play', gameId, store),
  install: (gameId) => ipcRenderer.invoke('game:install', gameId),
  getDownloads: () => ipcRenderer.invoke('downloads:get'),
  openDownloads: (store) => ipcRenderer.invoke('downloads:open', store),
  buy: (gameId, store) => ipcRenderer.invoke('store:buy', gameId, store),
  getNews: () => ipcRenderer.invoke('news:get'),
  loadNews: (force) => ipcRenderer.invoke('news:load', force),
  openSale: (store) => ipcRenderer.invoke('news:open-sale', store),
  openSaleGame: (store, gameId) => ipcRenderer.invoke('news:open-game', store, gameId),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveTheme: (choice) => ipcRenderer.invoke('settings:theme', choice),
  setZoom: (percent) => ipcRenderer.invoke('settings:zoom', percent),
  setOnline: (online) => ipcRenderer.invoke('settings:online', online),
  connectStore: (store, key) => ipcRenderer.invoke('account:connect', store, key),
  disconnectStore: (store) => ipcRenderer.invoke('account:disconnect', store),
  showInstalled: (store) => ipcRenderer.invoke('account:show-installed', store),
  openKeyPage: (store) => ipcRenderer.invoke('account:key-page', store),
  refreshAccounts: (force) => ipcRenderer.invoke('account:refresh', force),
};

contextBridge.exposeInMainWorld('aether', bridge);
