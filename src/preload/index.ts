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
  play: (gameId) => ipcRenderer.invoke('game:play', gameId),
  getDownloads: () => ipcRenderer.invoke('downloads:get'),
  openDownloads: (store) => ipcRenderer.invoke('downloads:open', store),
  buy: (gameId, store) => ipcRenderer.invoke('store:buy', gameId, store),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveTheme: (choice) => ipcRenderer.invoke('settings:theme', choice),
  setZoom: (percent) => ipcRenderer.invoke('settings:zoom', percent),
  setOnline: (online) => ipcRenderer.invoke('settings:online', online),
  setConnected: (store, connected) => ipcRenderer.invoke('store:connect', store, connected),
};

contextBridge.exposeInMainWorld('aether', bridge);
