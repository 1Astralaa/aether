import { contextBridge, ipcRenderer } from 'electron';
import type { AetherBridge } from '../shared/home.js';

const bridge: AetherBridge = {
  getLibrary: () => ipcRenderer.invoke('library:get'),
  scan: () => ipcRenderer.invoke('library:scan'),
  getStore: () => ipcRenderer.invoke('store:get'),
  play: (gameId) => ipcRenderer.invoke('game:play', gameId),
  buy: (gameId, store) => ipcRenderer.invoke('store:buy', gameId, store),
};

contextBridge.exposeInMainWorld('aether', bridge);
