import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bridge, DRAWS_TITLE_BAR, updates } from './lib/bridge';
import { Updating } from './pages/Updating';
import './styles/themes.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {updates && location.hash === '#update' ? <Updating bridge={bridge} updates={updates} /> : <App bridge={bridge} updates={updates} titleBar={DRAWS_TITLE_BAR} />}
  </StrictMode>,
);
