import type { GameKind, LibraryGame, LibraryScan } from '../../shared/home';
import { GameCard } from '../components/GameCard';
import { byInstalled, hiddenLine, searchGames, SORTS, sortGames, type InstalledFilter, type SortId } from '../lib/library';

export interface LibraryView {
  kind: GameKind;
  installed: InstalledFilter;
  sort: SortId;
}

interface Props {
  scan: LibraryScan;
  now: Date;
  query: string;
  clearQuery: () => void;
  view: LibraryView;
  setView: (view: LibraryView) => void;
  open: (game: LibraryGame) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
  goToSettings: () => void;
}

export function Library({ scan, now, query, clearQuery, view, setView, open, play, install, goToSettings }: Props) {
  const matches = searchGames(scan.games, query);
  const hasApps = scan.games.some((game) => game.kind === 'app');
  // If the last app is uninstalled, its button goes away, so don't stay on it.
  const kind = hasApps ? view.kind : 'game';
  const ofKind = matches.filter((game) => game.kind === kind);
  // With nothing left to install, there is nothing to choose between.
  const hasMore = scan.games.some((game) => !game.installed);
  const installed = hasMore ? view.installed : 'any';
  const shown = sortGames(byInstalled(ofKind, installed), view.sort);

  const kindButton = (id: GameKind, label: string) => (
    <button type="button" className="chip" aria-pressed={kind === id} onClick={() => setView({ ...view, kind: id })}>
      {label} <span>{matches.filter((game) => game.kind === id).length}</span>
    </button>
  );

  const installedButton = (id: InstalledFilter, label: string) => (
    <button type="button" className="chip" aria-pressed={installed === id} onClick={() => setView({ ...view, installed: installed === id ? 'any' : id })}>
      {label} <span>{byInstalled(ofKind, id).length}</span>
    </button>
  );

  const emptyLine = () => {
    if (installed === 'yes') return 'None of these are installed.';
    if (installed === 'no') return 'All of these are installed.';
    if (scan.storesHidden.length) return `${hiddenLine(scan.storesHidden)}.`;
    if (!scan.storesFound.length) return 'Aether couldn’t find any stores on this PC. If one is installed, open it once, then scan again.';
    return 'No installed games found. Install one from Steam, Epic, GOG or Xbox and it will appear here.';
  };

  return (
    <main className="wide">
      <h1 className="unseen">Library</h1>
      <div className="library-tools">
        {kindButton('game', 'All games')}
        {hasApps && kindButton('app', 'Apps')}
        {hasMore && (
          <>
            <span className="tools-gap" />
            {installedButton('yes', 'Installed')}
            {installedButton('no', 'Not installed')}
          </>
        )}
        <select aria-label="Sort by" value={view.sort} onChange={(event) => setView({ ...view, sort: event.target.value as SortId })}>
          {Object.entries(SORTS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {shown.length ? (
        <ul className="library-grid">
          {shown.map((game) => (
            <GameCard key={game.id} game={game} now={now} heading="h2" open={() => open(game)} play={() => play(game)} install={() => install(game)} />
          ))}
        </ul>
      ) : (
        <div className="row-empty">
          {query.trim() ? (
            <>
              <p>
                No {kind === 'app' ? 'apps' : 'games'} match “{query.trim()}”.
              </p>
              <button type="button" className="button" onClick={clearQuery}>
                Clear search
              </button>
            </>
          ) : (
            <>
              <p>{emptyLine()}</p>
              {installed === 'any' ? (
                <button type="button" className="button" onClick={goToSettings}>
                  Open Settings
                </button>
              ) : (
                <button type="button" className="button" onClick={() => setView({ ...view, installed: 'any' })}>
                  Show all
                </button>
              )}
            </>
          )}
        </div>
      )}

      {scan.problems.length > 0 && (
        <p className="library-note">
          Some things were skipped, so a game may be missing.{' '}
          <button type="button" className="link" onClick={goToSettings}>
            See why in Settings
          </button>
        </p>
      )}
    </main>
  );
}
