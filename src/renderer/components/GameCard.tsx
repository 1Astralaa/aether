import { STORE_NAMES, type LibraryGame, type RunningGame } from '../../shared/home';
import type { GameLines } from '../../shared/layout';
import { playedLine } from '../lib/home';
import { ownersOf, type NamedPerson } from '../lib/people';
import { runningLine } from '../lib/running';
import { Cover } from './Cover';
import { People } from './People';

interface Props {
  game: LibraryGame;
  now: Date;
  /** The accounts to name on games, or none if the owner turned that off. */
  people: NamedPerson[];
  /** Missing if it isn't open. */
  running?: RunningGame;
  heading: 'h2' | 'h3';
  /** Tells apart the same game in two rows. */
  row?: string;
  /** What to say under the name. Everything if this is left out. */
  lines?: GameLines;
  open: () => void;
  play: () => void;
  install: () => void;
}

export const cardId = (gameId: string, row = '') => `card-${row}${gameId}`;

export function GameCard({ game, now, people, running, heading: Heading, row, lines, open, play, install }: Props) {
  // An app can be opened again to bring it back, but a game that is running has nothing to start.
  const playing = running !== undefined && game.kind === 'game';
  const action = playing ? 'Playing' : !game.installed ? 'Install' : game.kind === 'app' ? 'Open' : 'Play';
  const owners = ownersOf(game, people);
  return (
    <li>
      <button type="button" className="card-open" id={cardId(game.id, row)} aria-label={`About ${game.name}`} onClick={open}>
        <Cover src={game.cover} name={game.name} />
      </button>
      <div className="library-text">
        <div>
          <Heading className="card-name">{game.name}</Heading>
          {running ? <p className="running">{runningLine(running, game.kind, now)}</p> : lines?.playtime !== false && <p>{playedLine(game, now)}</p>}
          {lines?.stores !== false && <p className="card-quiet">{game.stores.map((id) => STORE_NAMES[id]).join(', ')}{!game.installed && ' · Not installed'}</p>}
          {lines?.accounts !== false && owners.length > 0 && <People people={owners} />}
        </div>
        <button type="button" className="button" aria-label={`${action} ${game.name}`} aria-disabled={playing} onClick={playing ? undefined : game.installed ? play : install}>
          {action}
        </button>
      </div>
    </li>
  );
}
