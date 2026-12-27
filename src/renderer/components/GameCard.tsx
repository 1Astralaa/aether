import { STORE_NAMES, type LibraryGame } from '../../shared/home';
import { playedLine } from '../lib/home';
import { ownersOf, type NamedPerson } from '../lib/people';
import { Cover } from './Cover';
import { People } from './People';

interface Props {
  game: LibraryGame;
  now: Date;
  /** The accounts to tell apart, or none if there is only one. */
  people: NamedPerson[];
  heading: 'h2' | 'h3';
  open: () => void;
  play: () => void;
  install: () => void;
}

export const cardId = (gameId: string) => `card-${gameId}`;

export function GameCard({ game, now, people, heading: Heading, open, play, install }: Props) {
  const action = !game.installed ? 'Install' : game.kind === 'app' ? 'Open' : 'Play';
  const owners = ownersOf(game, people);
  return (
    <li>
      <button type="button" className="card-open" id={cardId(game.id)} aria-label={`About ${game.name}`} onClick={open}>
        <Cover src={game.cover} name={game.name} />
      </button>
      <div className="library-text">
        <div>
          <Heading className="card-name">{game.name}</Heading>
          <p>{playedLine(game, now)}</p>
          <p className="card-quiet">{game.stores.map((id) => STORE_NAMES[id]).join(', ')}{!game.installed && ' · Not installed'}</p>
          {owners.length > 0 && <People people={owners} />}
        </div>
        <button type="button" className="button" aria-label={`${action} ${game.name}`} onClick={game.installed ? play : install}>
          {action}
        </button>
      </div>
    </li>
  );
}
