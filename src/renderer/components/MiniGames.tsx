import type { Guessing, LibraryGame, RunningGame, Shelves } from '../../shared/home';
import { GuessGame } from './GuessGame';
import { Wheel } from './Wheel';

/** What is open, kept while the owner goes to other pages. */
export interface MiniView {
  open: 'wheel' | 'guess' | null;
  /** The ids of the games on the wheel. Null until it's first opened. */
  wheel: string[] | null;
  /** The game the wheel stopped at last. */
  winner: string | null;
}

export const NO_MINI_GAME: MiniView = { open: null, wheel: null, winner: null };

/** Everything the mini games need that isn't already on Home. */
export interface MiniGameProps {
  view: MiniView;
  setView: (view: MiniView) => void;
  /** Missing in the older version. */
  guessing?: { load: () => Promise<Guessing | null>; save: (guessing: Guessing) => Promise<void> };
}

interface Props extends MiniGameProps {
  /** Without hidden games. */
  library: LibraryGame[];
  shelves: Shelves;
  running: RunningGame[];
  now: Date;
  /** Takes the row off Home. Missing if Home can't be changed. */
  hide?: () => void;
  open: (game: LibraryGame, row?: string) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
}

const PANEL_ID = 'mini-game';

/** Small things to play with at the end of Home. Each stays closed until it's pressed. */
export function MiniGames({ view, setView, guessing, library, hide, ...rest }: Props) {
  const games = library.filter(({ kind }) => kind === 'game');
  const shared = { library: games, ...rest };
  const choice = (id: 'wheel' | 'guess', name: string, note: string) => (
    <button type="button" aria-expanded={view.open === id} aria-controls={PANEL_ID} onClick={() => setView({ ...view, open: view.open === id ? null : id })}>
      <strong>{name}</strong>
      <span>{note}</span>
    </button>
  );
  return (
    <section className="game-row mini-games" aria-labelledby="mini-games" data-show="mini-games">
      <div className="row-head">
        <h2 id="mini-games">Mini games</h2>
        {hide && (
          <div className="row-actions">
            <button type="button" className="button" aria-label="Hide mini games" onClick={hide}>
              Hide
            </button>
          </div>
        )}
      </div>
      <div className="mini-choices">
        {choice('wheel', 'Spin the wheel', 'Let it choose what you play')}
        {guessing && choice('guess', 'Guess the game', 'A blurred cover each day')}
      </div>
      <div id={PANEL_ID} className="mini-panel" hidden={!view.open}>
        {view.open === 'wheel' && <Wheel {...shared} view={view} setView={setView} />}
        {view.open === 'guess' && guessing && <GuessGame {...shared} {...guessing} />}
      </div>
    </section>
  );
}
