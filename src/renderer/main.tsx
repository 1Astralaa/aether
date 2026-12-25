import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bridge, DRAWS_TITLE_BAR } from './lib/bridge';
import './styles/themes.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App bridge={bridge} titleBar={DRAWS_TITLE_BAR} />
  </StrictMode>,
);
