import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/renderer/App';
import '../src/renderer/styles/themes.css';
import '../src/renderer/styles/app.css';
import type { AetherBridge, LibraryScan } from '../src/shared/home';
import { exampleHome } from './games';
import './preview.css';

const THEMES = ['Dark', 'Black', 'First Light', 'Ocean', 'Forest', 'Plum', 'Ember', 'High contrast', 'Light', 'Paper', 'Mist', 'Rose'];
const TIMES = { Now: null, Morning: 9, Afternoon: 15, Evening: 20 };

const scan = (filled: boolean): LibraryScan => ({
  // Aether only finds installed games so far.
  games: filled ? exampleHome.library.filter((game) => game.installed) : [],
  storesFound: ['steam', 'epic', 'gog', 'xbox'],
  problems: [],
  scannedAt: new Date().toISOString(),
});

const bridgeTo = (filled: boolean): AetherBridge => ({
  getLibrary: async () => scan(filled),
  scan: async () => scan(filled),
  getStore: async () => (filled ? exampleHome.store : null),
  play: async () => ({ ok: false, message: 'This is a preview, so games don’t start.' }),
  buy: async () => ({ ok: false, message: 'This is a preview, so store pages don’t open.' }),
});

function Preview() {
  const [theme, setTheme] = useState('Dark');
  const [time, setTime] = useState<keyof typeof TIMES>('Now');
  const [filled, setFilled] = useState(true);
  const bridge = useMemo(() => bridgeTo(filled), [filled]);
  const clock = useMemo(() => {
    const hour = TIMES[time];
    return () => {
      const date = new Date();
      if (hour !== null) date.setHours(hour, 0, 0, 0);
      return date;
    };
  }, [time]);

  return (
    <div className="preview" data-theme={theme.toLowerCase().replace(' ', '-')}>
      <App bridge={bridge} clock={clock} />
      <form className="preview-bar" aria-label="Preview controls">
        <span>Preview with invented games. This bar isn’t part of Aether.</span>
        <label>
          Games
          <select value={filled ? 'filled' : 'empty'} onChange={(e) => setFilled(e.target.value === 'filled')}>
            <option value="filled">Example games</option>
            <option value="empty">None</option>
          </select>
        </label>
        <label>
          Time
          <select value={time} onChange={(e) => setTime(e.target.value as keyof typeof TIMES)}>
            {Object.keys(TIMES).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Theme
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            {THEMES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </form>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
