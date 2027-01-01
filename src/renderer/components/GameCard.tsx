import { memo, type MouseEvent } from 'react';
import { STORE_NAMES, type LibraryGame, type RunningGame, type TrophyStart } from '../../shared/home';
import type { GameLines } from '../../shared/layout';
import { playedLine } from '../lib/home';
import { progressLine } from '../lib/library';
import { ownersOf, type NamedPerson } from '../lib/people';
import { ratingLine } from '../lib/reviews';
import { runningLine } from '../lib/running';
import { Cover } from './Cover';
import { NeedsUpdate } from './NeedsUpdate';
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
  /** Only there while games are sorted by it. Null if its achievements aren't known or it has none. */
  progress?: TrophyStart | null;
  /** The owner's own. Only there while games are sorted by it, and null for one they haven't rated. */
  rating?: number | null;
  favourite?: boolean;
  /** Missing in the older version, which has no favourites. */
  setFavourite?: (game: LibraryGame, on: boolean) => void;
  added?: boolean;
  /** Only there while choosing games, for a collection or to hide. The card then adds or removes its game instead. */
  setAdded?: (game: LibraryGame, added: boolean) => void;
  /** What games are being chosen for. */
  choosing?: 'collection' | 'hide';
  /** Only there for a hidden game. Takes the place of Play. */
  unhide?: (game: LibraryGame) => void;
  open: (game: LibraryGame, row?: string) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
  /** Opens the game's menu, from the right mouse button or the Menu key. */
  menu?: (game: LibraryGame, event: MouseEvent<HTMLElement>) => void;
}

export const cardId = (gameId: string, row = '') => `card-${row}${gameId}`;

export const starId = (gameId: string, row = '') => `star-${row}${gameId}`;

/** Only drawn again when something it's given changes, so give it functions from `useSteady`. */
export const GameCard = memo(function GameCard({ game, now, people, running, heading: Heading, row, lines, progress, rating, favourite = false, setFavourite, added = false, setAdded, choosing = 'collection', unhide, open, play, install, menu }: Props) {
  // An app can be opened again to bring it back, but a game that is running has nothing to start.
  const playing = running !== undefined && game.kind === 'game';
  const action = playing ? 'Playing' : !game.installed ? 'Install' : game.kind === 'app' ? 'Open' : 'Play';
  const owners = ownersOf(game, people);
  const [chosen, choose] = choosing === 'hide' ? ['Hidden', 'Hide'] : ['Added', 'Add'];
  return (
    <li data-show="game" data-game={game.id} onContextMenu={menu && ((event) => menu(game, event))}>
      {setAdded ? (
        // The button below does the same, so the keyboard and screen readers only need that one.
        <button type="button" className="card-open" tabIndex={-1} aria-hidden="true" onClick={() => setAdded(game, !added)}>
          <Cover src={game.cover} name={game.name} />
        </button>
      ) : (
        <button type="button" className="card-open" id={cardId(game.id, row)} aria-label={`About ${game.name}`} onClick={() => open(game, row)}>
          <Cover src={game.cover} name={game.name} />
        </button>
      )}
      {setFavourite && !setAdded && <Star id={starId(game.id, row)} name={game.name} on={favourite} set={(on) => setFavourite(game, on)} />}
      <div className="library-text">
        <div>
          <Heading className="card-name">{game.name}</Heading>
          {running ? <p className="running">{runningLine(running, game.kind, now)}</p> : lines?.playtime !== false && <p>{playedLine(game, now)}</p>}
          {!running && <NeedsUpdate game={game} />}
          {progress !== undefined && game.kind === 'game' && <p>{progress ? progressLine(progress) : 'No achievements to show'}</p>}
          {rating !== undefined && game.kind === 'game' && <p>{rating === null ? 'Not rated yet' : `You gave it ${ratingLine(rating)}`}</p>}
          {lines?.stores !== false && <p className="card-quiet">{game.stores.map((id) => STORE_NAMES[id]).join(', ')}{!game.installed && ' · Not installed'}</p>}
          {lines?.accounts !== false && owners.length > 0 && <People people={owners} />}
        </div>
        {setAdded ? (
          <button type="button" className="button" aria-label={`${added ? chosen : choose} ${game.name}`} aria-pressed={added} onClick={() => setAdded(game, !added)}>
            {added ? chosen : choose}
          </button>
        ) : unhide ? (
          <button type="button" className="button" aria-label={`Show ${game.name} again`} onClick={() => unhide(game)}>
            Show again
          </button>
        ) : (
          <button type="button" className="button" aria-label={`${action} ${game.name}`} aria-disabled={playing} onClick={playing ? undefined : () => (game.installed ? play : install)(game)}>
            {action}
          </button>
        )}
      </div>
    </li>
  );
});
