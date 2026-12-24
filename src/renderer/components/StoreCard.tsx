import type { StoreGame } from '../../shared/home';
import { money } from '../lib/home';
import { severalLine } from '../lib/store';
import { Cover } from './Cover';

export const storeCardId = (gameId: string) => `for-sale-${gameId}`;

interface Props {
  game: StoreGame;
  pence: number;
  /** The quiet line under the name. */
  line: string;
  open: () => void;
}

/** A game for sale. Selecting it opens its own page. */
export function StoreCard({ game, pence, line, open }: Props) {
  const several = severalLine(game);
  return (
    <li>
      <button type="button" className="store-card" id={storeCardId(game.id)} onClick={open}>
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
}
