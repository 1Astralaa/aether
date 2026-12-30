import { useEffect, useRef } from 'react';
import type { PastRecap } from '../../shared/home';
import { Cover } from '../components/Cover';
import { timePlayed } from '../lib/game';
import { recapTitle } from '../lib/recap';

interface Props {
  past: PastRecap[];
  open: (id: string) => void;
  back: () => void;
}

/** Every recap that has left the top bar, to look back on. */
export function PastRecaps({ past, open, back }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  return (
    <main className="wide">
      <div className="page-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            Past recaps
          </h1>
          <p>Each one is kept as it was. They stay on this PC.</p>
        </div>
        <button type="button" className="button" onClick={back}>
          Back to Library
        </button>
      </div>
      <ul className="library-grid">
        {past.map(({ id, minutes, game, cover }) => (
          <li key={id}>
            <button type="button" className="card-open" aria-label={`Open the recap for ${recapTitle(id)}`} onClick={() => open(id)}>
              <Cover src={cover} name={game} />
            </button>
            <div className="library-text">
              <div>
                <h2 className="card-name">{recapTitle(id)}</h2>
                <p>{timePlayed(minutes)}</p>
                <p className="card-quiet">Top game: {game}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
