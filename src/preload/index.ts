import { contextBridge, ipcRenderer } from 'electron';
import type { AetherBridge } from '../shared/home.js';

const bridge: AetherBridge = {
  getHome: () => ipcRenderer.invoke('home:get'),
  play: (gameId) => ipcRenderer.invoke('game:play', gameId),
};

contextBridge.exposeInMainWorld('aether', bridge);
