import { useEffect, useRef } from 'react';
import { STORE_NAMES, type LibraryGame } from '../../shared/home';
import { Cover } from '../components/Cover';
import { playedLine } from '../lib/home';
import { sizeLine } from '../lib/library';

interface Props {
  game: LibraryGame;
  now: Date;
  back: () => void;
  play: () => void;
}

export function Game({ game, now, back, play }: Props) {
  const names = game.stores.map((id) => STORE_NAMES[id]);
  const stores = names.join(', ');
  const title = useRef<HTMLHeadingElement>(null);
  // Tells a screen reader that the page changed, and starts keyboard use from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), [game.id]);

  return (
    <main className="wide">
      <button type="button" className="button" onClick={back}>
        Back
      </button>
      <div className="hero">
        <Cover src={game.hero ?? game.cover} name={game.name} />
      </div>
      <div className="game-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            {game.name}
          </h1>
          <p>{playedLine(game, now)}</p>
        </div>
        <button type="button" className="play-large" onClick={play}>
          {game.kind === 'app' ? 'Open' : 'Play'}
        </button>
      </div>
      <dl className="facts">
        <div>
          <dt>{game.kind === 'app' ? 'Open from' : 'Play from'}</dt>
          <dd>{stores}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{sizeLine(game.sizeBytes)}</dd>
        </div>
        <div>
          <dt>Who can see you {game.kind === 'app' ? 'use it' : 'play'}</dt>
          <dd>{names.join(' and ')} {names.length === 1 ? 'records' : 'record'} your playtime. Aether tells no one.</dd>
        </div>
      </dl>
    </main>
  );
}
