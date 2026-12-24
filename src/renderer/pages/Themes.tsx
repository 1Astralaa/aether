import { useEffect, useRef } from 'react';
import { matchWindows, pickTheme, themeInUse, THEMES, type Theme, type ThemeChoice, type ThemeKind } from '../../shared/themes';
import { Switch } from '../components/Switch';

interface Props {
  choice: ThemeChoice;
  windowsIsDark: boolean;
  change: (choice: ThemeChoice) => void;
  back: () => void;
}

export function Themes({ choice, windowsIsDark, change, back }: Props) {
  const current = themeInUse(choice, windowsIsDark);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const card = (theme: Theme) => {
    const chosen = theme.id === (choice.matchWindows ? choice[theme.kind] : current.id);
    return (
      <li key={theme.id}>
        <button type="button" className="theme-card" aria-pressed={chosen} onClick={() => change(pickTheme(choice, theme))}>
          <span className="theme-sample" data-theme={theme.id} aria-hidden="true">
            <span className="sample-buttons">
              <span />
              <span />
              <span />
            </span>
            <span className="sample-games">
              <span />
              <span />
              <span />
            </span>
            <span className="sample-line" />
            <span className="sample-line" />
          </span>
          <span className="theme-name">{theme.name}</span>
          <span className="theme-note">{choice.matchWindows && chosen ? `Used when Windows is ${theme.kind}` : theme.note}</span>
        </button>
      </li>
    );
  };

  const group = (kind: ThemeKind, heading: string) => (
    <section className="theme-group" aria-labelledby={`${kind}-themes`}>
      <h2 id={`${kind}-themes`}>{heading}</h2>
      <ul>{THEMES.filter((theme) => theme.kind === kind).map(card)}</ul>
    </section>
  );

  return (
    <main className="narrow themes">
      <div className="themes-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            Themes
          </h1>
          <p aria-live="polite">
            Using {current.name}
            {choice.matchWindows && `, because Windows is ${windowsIsDark ? 'dark' : 'light'}`}.
          </p>
        </div>
        <button type="button" className="button" onClick={back}>
          Back to Settings
        </button>
      </div>
      <div className="match-windows">
        <div>
          <h2>Match Windows</h2>
          <p>Pick one dark and one light theme. Aether switches when Windows does.</p>
        </div>
        <Switch label="Match Windows" on={choice.matchWindows} change={(on) => change(matchWindows(choice, on, windowsIsDark))} />
      </div>
      {group('dark', 'Dark themes')}
      {group('light', 'Light themes')}
    </main>
  );
}
