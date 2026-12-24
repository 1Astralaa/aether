import { STORE_NAMES, type LibraryGame } from '../../shared/home';
import { playedLine } from '../lib/home';
import { Cover } from './Cover';

interface Props {
  game: LibraryGame;
  now: Date;
  heading: 'h2' | 'h3';
  open: () => void;
  play: () => void;
}

export const cardId = (gameId: string) => `card-${gameId}`;

export function GameCard({ game, now, heading: Heading, open, play }: Props) {
  const action = game.kind === 'app' ? 'Open' : 'Play';
  return (
    <li>
      <button type="button" className="card-open" id={cardId(game.id)} aria-label={`About ${game.name}`} onClick={open}>
        <Cover src={game.cover} name={game.name} />
      </button>
      <div className="library-text">
        <div>
          <Heading className="card-name">{game.name}</Heading>
          <p>{playedLine(game, now)}</p>
          <p className="card-quiet">{game.stores.map((id) => STORE_NAMES[id]).join(', ')}</p>
        </div>
        <button type="button" className="button" aria-label={`${action} ${game.name}`} onClick={play}>
          {action}
        </button>
      </div>
    </li>
  );
}
