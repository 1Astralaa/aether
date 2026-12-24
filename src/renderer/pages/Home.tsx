import { STORE_NAMES, type HomeData, type LibraryGame, type StoreGame } from '../../shared/home';
import { Cover } from '../components/Cover';
import { GameRow } from '../components/GameRow';
import { cheapest, checkedLine, greeting, libraryRow, money, playedLine, storeRow, weekLine } from '../lib/home';
import type { PageId } from './pages';

interface Props {
  data: HomeData;
  now: Date;
  go: (page: PageId) => void;
  play: (game: LibraryGame) => void;
}

export function Home({ data, now, go, play }: Props) {
  const { library, store } = data;
  return (
    <main className="home">
      <div className="greeting">
        <h1>{greeting(now)}</h1>
        <p>{weekLine(library)}</p>
      </div>

      <GameRow
        title="From the stores"
        note={store ? checkedLine(store.checkedAt, now) : undefined}
        link={{ label: 'See all prices', go: () => go('prices') }}
        empty={
          store
            ? 'Nothing new to show. Games you don’t own appear here after you check prices.'
            : 'Aether can’t check prices yet. Games you don’t own will appear here once it can.'
        }
      >
        {storeRow(store?.games ?? []).map((game) => (
          <StoreCard key={game.id} game={game} open={() => go('prices')} />
        ))}
      </GameRow>

      <GameRow
        title="From your library"
        link={{ label: library?.length ? `See all ${library.length}` : 'Open library', go: () => go('library') }}
        empty={
          library
            ? 'No installed games found. Games you install will appear here.'
            : 'Aether can’t look for games on this PC yet. Your installed games will appear here once it can.'
        }
      >
        {libraryRow(library ?? []).map((game) => (
          <LibraryCard key={game.id} game={game} now={now} play={() => play(game)} />
        ))}
      </GameRow>
    </main>
  );
}

function StoreCard({ game, open }: { game: StoreGame; open: () => void }) {
  const best = cheapest(game.prices);
  if (!best) return null;
  const where = game.prices.length > 1 ? `Cheapest on ${STORE_NAMES[best.store]}` : `On ${STORE_NAMES[best.store]}`;
  return (
    <li>
      <button type="button" className="store-card" onClick={open}>
        <Cover src={game.cover} name={game.name} />
        <span className="card-text">
          <span className="card-name">{game.name}</span>
          <span className="card-price">{money(best.pence)}</span>
          <span className="card-quiet">{where}</span>
        </span>
      </button>
    </li>
  );
}

function LibraryCard({ game, now, play }: { game: LibraryGame; now: Date; play: () => void }) {
  return (
    <li>
      <Cover src={game.cover} name={game.name} />
      <div className="library-text">
        <div>
          <h3 className="card-name">{game.name}</h3>
          <p>{playedLine(game, now)}</p>
          <p className="card-quiet">{game.stores.map((id) => STORE_NAMES[id]).join(', ')}</p>
        </div>
        <button type="button" className="button" aria-label={`Play ${game.name}`} onClick={play}>
          Play
        </button>
      </div>
    </li>
  );
}
