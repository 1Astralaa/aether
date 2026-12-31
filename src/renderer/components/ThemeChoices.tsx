import { matchWindows, pickTheme, themeInUse, THEMES, type Theme, type ThemeChoice, type ThemeKind } from '../../shared/themes';
import { SEASONS } from '../../shared/seasons';
import { Switch } from './Switch';

interface Props {
  choice: ThemeChoice;
  windowsIsDark: boolean;
  change: (choice: ThemeChoice) => void;
  /** When the choice comes back, such as "2 January", if a season is showing instead. */
  back?: string;
}

/** Every theme, and whether to follow Windows. */
export function ThemeChoices({ choice, windowsIsDark, change, back }: Props) {
  const current = themeInUse(choice, windowsIsDark);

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
          <span className="theme-note">{choice.matchWindows && chosen ? `Used when Windows is ${theme.kind}` : back && chosen ? `Comes back on ${back}` : theme.note}</span>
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
    <>
      {group('dark', 'Dark themes')}
      {group('light', 'Light themes')}
    </>
  );
}

const events = new Intl.ListFormat('en-GB').format(SEASONS.map(({ name }) => name));

export function SeasonalThemes({ on, change }: { on: boolean; change: (on: boolean) => void }) {
  return (
    <li className="setting" data-show="seasonal">
      <p>
        <strong>Seasonal themes</strong>
        <span className="setting-note">Changes Aether’s colours and loading screen for {events}. Halloween starts on 1 October and Christmas on 1 December. Your own theme comes back by itself. High contrast keeps its colours.</span>
      </p>
      <Switch label="Seasonal themes" on={on} change={change} />
    </li>
  );
}

export function MatchWindows({ choice, windowsIsDark, change }: Props) {
  return (
    <li className="setting">
      <p>
        <strong>Match Windows</strong>
        <span className="setting-note">Pick one dark and one light theme. Aether switches when Windows does.</span>
      </p>
      <Switch label="Match Windows" on={choice.matchWindows} change={(on) => change(matchWindows(choice, on, windowsIsDark))} />
    </li>
  );
}
