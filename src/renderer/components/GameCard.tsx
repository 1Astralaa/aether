import { STORE_NAMES, type LibraryGame, type RunningGame } from '../../shared/home';
import type { GameLines } from '../../shared/layout';
import { playedLine } from '../lib/home';
import { ownersOf, type NamedPerson } from '../lib/people';
import { runningLine } from '../lib/running';
import { Cover } from './Cover';
import { People } from './People';
import { Star } from './Star';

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
  /** Missing in the older version, which has no favourites. */
  star?: { on: boolean; set: (on: boolean) => void };
  /** Only there while choosing games for a collection. The card then adds or removes its game instead. */
  choosing?: { added: boolean; set: (added: boolean) => void };
  open: () => void;
  play: () => void;
  install: () => void;
}

export const cardId = (gameId: string, row = '') => `card-${row}${gameId}`;

export const starId = (gameId: string, row = '') => `star-${row}${gameId}`;

export function GameCard({ game, now, people, running, heading: Heading, row, lines, star, choosing, open, play, install }: Props) {
  // An app can be opened again to bring it back, but a game that is running has nothing to start.
  const playing = running !== undefined && game.kind === 'game';
  const action = playing ? 'Playing' : !game.installed ? 'Install' : game.kind === 'app' ? 'Open' : 'Play';
  const owners = ownersOf(game, people);
  return (
    <li>
      {choosing ? (
        // The button below does the same, so the keyboard and screen readers only need that one.
        <button type="button" className="card-open" tabIndex={-1} aria-hidden="true" onClick={() => choosing.set(!choosing.added)}>
          <Cover src={game.cover} name={game.name} />
        </button>
      ) : (
        <button type="button" className="card-open" id={cardId(game.id, row)} aria-label={`About ${game.name}`} onClick={open}>
          <Cover src={game.cover} name={game.name} />
        </button>
      )}
      {star && !choosing && <Star id={starId(game.id, row)} name={game.name} {...star} />}
      <div className="library-text">
        <div>
          <Heading className="card-name">{game.name}</Heading>
          {running ? <p className="running">{runningLine(running, game.kind, now)}</p> : lines?.playtime !== false && <p>{playedLine(game, now)}</p>}
          {lines?.stores !== false && <p className="card-quiet">{game.stores.map((id) => STORE_NAMES[id]).join(', ')}{!game.installed && ' · Not installed'}</p>}
          {lines?.accounts !== false && owners.length > 0 && <People people={owners} />}
        </div>
        {choosing ? (
          <button type="button" className="button" aria-label={`${choosing.added ? 'Added' : 'Add'} ${game.name}`} aria-pressed={choosing.added} onClick={() => choosing.set(!choosing.added)}>
            {choosing.added ? 'Added' : 'Add'}
          </button>
        ) : (
          <button type="button" className="button" aria-label={`${action} ${game.name}`} aria-disabled={playing} onClick={playing ? undefined : game.installed ? play : install}>
            {action}
          </button>
        )}
      </div>
    </li>
  );
}
