import { useEffect, useId, useRef, useState } from 'react';
import type { LibraryGame, RunningGame, Shelves } from '../../shared/home';
import { calm } from '../lib/sideways';
import { fillWheel, LEAST_ON_WHEEL, MOST_ON_WHEEL, partShape, turnTo, wheelSources } from '../lib/wheel';
import { cardId } from './GameCard';
import { GamePicker } from './GamePicker';
import type { MiniView } from './MiniGames';

interface Props {
  view: MiniView;
  setView: (view: MiniView) => void;
  /** Every game that isn't hidden. */
  library: LibraryGame[];
  shelves: Shelves;
  running: RunningGame[];
  open: (game: LibraryGame, row?: string) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
}

/** The same as in app.css. */
const SPIN = 4500;
const ROW = 'wheel-';
/** How wide a store's cover is when it's as tall as the wheel's radius. That is always wider than its part. */
const COVER = (100 * 460) / 215;

/** The owner's games on a wheel that chooses one by chance. */
export function Wheel({ view, setView, library, shelves, running, open, play, install }: Props) {
  const id = useId();
  const sources = wheelSources(library, shelves);
  const start = () => (sources[0] ? fillWheel(sources[0].source, library, shelves) : []);
  // Kept from the start, so that the games don't change each time the page is drawn.
  const [first] = useState(start);
  const chosen = view.wheel ?? first;
  const games = chosen.flatMap((id) => library.find((game) => game.id === id) ?? []);
  const winner = games.find((game) => game.id === view.winner);
  const [turned, setTurned] = useState(() => (winner ? -games.indexOf(winner) * (360 / games.length) : 0));
  const [spinning, setSpinning] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  const latest = useRef({ view, setView });
  useEffect(() => {
    latest.current = { view, setView };
  });
  const landing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(landing.current), []);

  const change = (wheel: string[]) => {
    // The pointer is at the first one again.
    setTurned(0);
    setView({ ...view, wheel, winner: null });
  };

  const spin = () => {
    if (spinning || games.length < LEAST_ON_WHEEL) return;
    const at = Math.floor(Math.random() * games.length);
    const won = games[at]!.id;
    setTurned(turnTo(turned, games.length, at, Math.random()));
    setView({ ...view, wheel: games.map((game) => game.id), winner: null });
    setSpinning(true);
    landing.current = setTimeout(() => {
      setSpinning(false);
      latest.current.setView({ ...latest.current.view, winner: won });
    }, calm() ? 0 : SPIN);
  };

  const path = partShape(Math.max(games.length, LEAST_ON_WHEEL));
  const playing = running.some((one) => one.id === winner?.id);

  return (
    <div className="wheel" ref={panel}>
      <div className="wheel-side">
        {games.length >= LEAST_ON_WHEEL ? (
          <>
            <svg className="wheel-picture" viewBox="-104 -112 208 216" aria-hidden="true">
              <defs>
                <clipPath id={`${id}part`}>
                  <path d={path} />
                </clipPath>
              </defs>
              <g className="wheel-turning" style={{ transform: `rotate(${turned}deg)` }} data-spinning={spinning}>
                {games.map((game, at) => (
                  <g key={game.id} transform={`rotate(${(at * 360) / games.length})`}>
                    <path d={path} className="wheel-plain" />
                    {game.cover ? (
                      <image href={game.cover} x={-COVER / 2} y="-100" width={COVER} height="100" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}part)`} />
                    ) : (
                      <text y="-64" textAnchor="middle">
                        {game.name.length > 14 ? `${game.name.slice(0, 13)}…` : game.name}
                      </text>
                    )}
                    <path d={path} className="wheel-edge" />
                  </g>
                ))}
                <circle r="13" className="wheel-middle" />
              </g>
              <path d="M-9 -110H9L0 -90Z" className="wheel-pointer" />
            </svg>
            <button type="button" className="play-large" aria-disabled={spinning} onClick={spin}>
              {spinning ? 'Spinning' : winner ? 'Spin again' : 'Spin'}
            </button>
          </>
        ) : (
          <p>Put at least {LEAST_ON_WHEEL} games on the wheel to spin it.</p>
        )}
      </div>

      <div className="wheel-games">
        <div className="wheel-result" role="status">
          {winner && !spinning && (
            <>
              <h3>{winner.name}</h3>
              <p>The wheel has spoken.</p>
            </>
          )}
        </div>
        {winner && !spinning && (
          <div className="wheel-buttons">
            <button type="button" className="button button-main" aria-label={`${playing ? 'Playing' : winner.installed ? 'Play' : 'Install'} ${winner.name}`} aria-disabled={playing} onClick={playing ? undefined : () => (winner.installed ? play(winner) : install(winner))}>
              {playing ? 'Playing' : winner.installed ? 'Play' : 'Install'}
            </button>
            <button type="button" className="button" id={cardId(winner.id, ROW)} onClick={() => open(winner, ROW)}>
              Open game page
            </button>
          </div>
        )}

        <h3>On the wheel</h3>
        {sources.length > 0 && (
          <p>Fill it from one of these, or choose your own below.</p>
        )}
        {sources.length > 0 && (
          <div className="wheel-fill" role="group" aria-label="Fill the wheel from">
            {sources.map(({ source, name }) => (
              <button key={source} type="button" className="chip" aria-disabled={spinning} onClick={() => !spinning && change(fillWheel(source, library, shelves))}>
                {name}
              </button>
            ))}
          </div>
        )}
        <ul className="wheel-list">
          {games.map((game) => (
            <li key={game.id}>
              <span>{game.name}</span>
              <button
                type="button"
                className="link"
                aria-label={`Take ${game.name} off the wheel`}
                aria-disabled={spinning}
                onClick={() => {
                  if (spinning) return;
                  change(chosen.filter((one) => one !== game.id));
                  // The button that was pressed goes away.
                  panel.current?.querySelector('input')?.focus({ preventScroll: true });
                }}
              >
                Take off
              </button>
            </li>
          ))}
        </ul>
        {games.length < MOST_ON_WHEEL && !spinning && <GamePicker label="Add to the wheel" placeholder="Search for a game to add" waits library={library.filter(({ id }) => !chosen.includes(id))} choose={(one) => change([...games.map(({ id }) => id), one])} />}
      </div>
    </div>
  );
}
