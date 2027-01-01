import { useEffect, useRef, useState } from 'react';
import type { GameDetails, LibraryGame } from '../../shared/home';
import { Cover } from '../components/Cover';
import { cardId } from '../components/GameCard';
import { searchGames, sortGames } from '../lib/library';
import { bars, compare } from '../lib/look';

/** The ids of the two games. Null where one hasn't been chosen. */
export type ComparePair = [string | null, string | null];

interface Props {
  /** Every game that isn't hidden, and the chosen ones. */
  library: LibraryGame[];
  pair: ComparePair;
  choose: (pair: ComparePair) => void;
  now: Date;
  /** Changes when Aether has looked again. */
  scannedAt: string;
  load: (gameId: string, account: string | null) => Promise<GameDetails>;
  /** What Back goes to. */
  from: string;
  back: () => void;
  open: (game: LibraryGame, row: string) => void;
}

/** Tells its covers apart from the same games on other pages. */
const ROW = 'compare-';
const MOST_OFFERED = 6;
const SIDES = ['First game', 'Second game'] as const;
const FAILED: GameDetails = { about: null, developers: [], achievements: null, problem: 'Not loaded' };

/** Two games side by side: time, size and achievements. */
export function Compare({ library, pair, choose, now, scannedAt, load, from, back, open }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Coming back from a game's page, its cover already has the keyboard.
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);

  const found = pair.map((id) => library.find((game) => game.id === id));
  const [first, second] = [useDetails(found[0]?.id, scannedAt, load), useDetails(found[1]?.id, scannedAt, load)];
  const both = found[0] && found[1] ? ([found[0], found[1]] as [LibraryGame, LibraryGame]) : null;

  const set = (side: number, id: string | null) => {
    choose(side ? [pair[0], id] : [id, pair[1]]);
    // The button that was pressed goes away, so keep the keyboard's place.
    title.current?.focus({ preventScroll: true });
  };

  return (
    <main className="wide compare">
      <div className="page-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            Compare two games
          </h1>
          <p>See your time, their size and your achievements side by side.</p>
        </div>
        <button type="button" className="button" onClick={back}>
          Back to {from}
        </button>
      </div>

      <div className="compare-games">
        {SIDES.map((label, side) => {
          const game = found[side];
          return (
            <section key={label} aria-label={label}>
              {game ? (
                <>
                  <button type="button" className="card-open" id={cardId(game.id, ROW)} aria-label={`About ${game.name}`} onClick={() => open(game, ROW)}>
                    <Cover src={game.cover} name={game.name} />
                  </button>
                  <div>
                    <h2>{game.name}</h2>
                    <button type="button" className="button" aria-label={`Change ${game.name}`} onClick={() => set(side, null)}>
                      Change
                    </button>
                  </div>
                </>
              ) : (
                <Picker label={label} library={library.filter(({ id }) => id !== pair[1 - side])} choose={(id) => set(side, id)} />
              )}
            </section>
          );
        })}
      </div>

      {both ? (
        <table className="compare-table">
          <caption className="unseen">
            {both[0].name} and {both[1].name}
          </caption>
          <colgroup>
            <col />
            <col />
            <col />
          </colgroup>
          <thead className="unseen">
            <tr>
              <th scope="col">{both[0].name}</th>
              <td />
              <th scope="col">{both[1].name}</th>
            </tr>
          </thead>
          <tbody>
            {compare(both, [first, second], now).map((measure) => {
              const lengths = bars(measure);
              const side = (at: 0 | 1) => (
                <td>
                  <p>{measure.sides[at].text}</p>
                  {lengths[at] !== null && (
                    <span className="progress" aria-hidden="true">
                      <span style={{ width: `${lengths[at]}%` }} />
                    </span>
                  )}
                </td>
              );
              return (
                <tr key={measure.name}>
                  {side(0)}
                  <th scope="row">{measure.name}</th>
                  {side(1)}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="compare-note">{found.some(Boolean) ? 'Choose one more game to compare it with.' : 'Choose a game on each side.'}</p>
      )}
    </main>
  );
}

/** With every account's achievements together, as the Library adds up their time. Null until they are loaded, or with no game. */
function useDetails(id: string | undefined, scannedAt: string, load: Props['load']): GameDetails | null {
  const [found, setFound] = useState<{ id: string; details: GameDetails } | null>(null);
  useEffect(() => {
    if (!id) return;
    let current = true;
    const show = (details: GameDetails) => current && setFound({ id, details });
    load(id, null).then(show, () => show(FAILED));
    return () => {
      current = false;
    };
  }, [id, scannedAt, load]);
  return found && found.id === id ? found.details : null;
}

function Picker({ label, library, choose }: { label: string; library: LibraryGame[]; choose: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const offered = sortGames(searchGames(library, query), 'recent').slice(0, MOST_OFFERED);
  return (
    <div className="compare-picker">
      <input type="search" className="name-field" aria-label={`${label}: search your games`} placeholder="Search your games" autoComplete="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
      {offered.length ? (
        <ul>
          {offered.map((game) => (
            <li key={game.id}>
              <button type="button" onClick={() => choose(game.id)}>
                <Cover src={game.cover} name={game.name} />
                <span>{game.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>{query.trim() ? `No games match “${query.trim()}”.` : 'There are no other games in your library yet.'}</p>
      )}
    </div>
  );
}
