import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { AetherBridge } from '../shared/home';
import { App } from './App';
import './styles/themes.css';
import './styles/app.css';

declare global {
  interface Window {
    aether: AetherBridge;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App bridge={window.aether} />
  </StrictMode>,
);
