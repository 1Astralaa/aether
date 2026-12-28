import { STORE_NAMES, type LibraryGame, type RunningGame } from '../../shared/home';
import { playedLine } from '../lib/home';
import { ownersOf, type NamedPerson } from '../lib/people';
import { runningLine } from '../lib/running';
import { Cover } from './Cover';
import { People } from './People';

interface Props {
  game: LibraryGame;
  now: Date;
  /** The accounts to tell apart, or none if there is only one. */
  people: NamedPerson[];
  /** Missing if it isn't open. */
  running?: RunningGame;
  heading: 'h2' | 'h3';
  open: () => void;
  play: () => void;
  install: () => void;
}

export const cardId = (gameId: string) => `card-${gameId}`;

export function GameCard({ game, now, people, running, heading: Heading, open, play, install }: Props) {
  // An app can be opened again to bring it back, but a game that is running has nothing to start.
  const playing = running !== undefined && game.kind === 'game';
  const action = playing ? 'Playing' : !game.installed ? 'Install' : game.kind === 'app' ? 'Open' : 'Play';
  const owners = ownersOf(game, people);
  return (
    <li>
      <button type="button" className="card-open" id={cardId(game.id)} aria-label={`About ${game.name}`} onClick={open}>
        <Cover src={game.cover} name={game.name} />
      </button>
      <div className="library-text">
        <div>
          <Heading className="card-name">{game.name}</Heading>
          {running ? <p className="running">{runningLine(running, game.kind, now)}</p> : <p>{playedLine(game, now)}</p>}
          <p className="card-quiet">{game.stores.map((id) => STORE_NAMES[id]).join(', ')}{!game.installed && ' · Not installed'}</p>
          {owners.length > 0 && <People people={owners} />}
        </div>
        <button type="button" className="button" aria-label={`${action} ${game.name}`} aria-disabled={playing} onClick={playing ? undefined : game.installed ? play : install}>
          {action}
        </button>
      </div>
    </li>
  );
}
