import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bridge, DRAWS_TITLE_BAR, popups, updates } from './lib/bridge';
import { PopupWindow } from './pages/PopupWindow';
import { Updating } from './pages/Updating';
import './styles/themes.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {updates && location.hash === '#update' ? (
      <Updating bridge={bridge} updates={updates} />
    ) : popups && location.hash === '#popup' ? (
      <PopupWindow bridge={bridge} popups={popups} />
    ) : (
      <App bridge={bridge} updates={updates} popups={popups} titleBar={DRAWS_TITLE_BAR} />
    )}
  </StrictMode>,
);
