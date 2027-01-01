import { memo } from 'react';
import type { StoreGame } from '../../shared/home';
import { money } from '../lib/home';
import { severalLine } from '../lib/store';
import { Cover } from './Cover';

/** `row` is for a game that is on the page twice. */
export const storeCardId = (gameId: string, row = '') => `for-sale-${row}${gameId}`;

interface Props {
  game: StoreGame;
  pence: number;
  /** The quiet line under the name. */
  line: string;
  /** Goes in the card's id when the same game can be elsewhere on the page. */
  row?: string;
  open: (game: StoreGame) => void;
}

/** A game for sale. Selecting it opens its own page. Only drawn again when something about it changes, because the Store can have thousands. */
export const StoreCard = memo(function StoreCard({ game, pence, line, row, open }: Props) {
  const several = severalLine(game);
  return (
    <li>
      <button type="button" className="store-card" id={storeCardId(game.id, row)} onClick={() => open(game)}>
        <Cover src={game.cover} name={game.name} />
        <span className="card-text">
          <span className="card-name">{game.name}</span>
          <span className="card-price">{money(pence)}</span>
          {several && <span className="card-badge">{several}</span>}
          <span className="card-quiet">{line}</span>
        </span>
      </button>
    </li>
  );
});
