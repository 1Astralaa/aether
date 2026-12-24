import { STORE_NAMES, type HomeData, type LibraryGame, type StoreGame } from '../../shared/home';
import { Cover } from '../components/Cover';
import { GameCard } from '../components/GameCard';
import { GameRow } from '../components/GameRow';
import { cheapest, checkedLine, greeting, libraryRow, money, storeRow, weekLine } from '../lib/home';
import type { PageId } from './pages';

interface Props {
  data: HomeData;
  now: Date;
  go: (page: PageId) => void;
  open: (game: LibraryGame) => void;
  openInStore: (game: StoreGame) => void;
  play: (game: LibraryGame) => void;
}

export function Home({ data, now, go, open, openInStore, play }: Props) {
  const { library, store } = data;
  const gameCount = library.filter((game) => game.kind === 'game').length;
  return (
    <main className="home">
      <div className="greeting">
        <h1>{greeting(now)}</h1>
        <p>{weekLine(library, now)}</p>
      </div>

      <GameRow
        title="From the stores"
        note={store ? checkedLine(store.checkedAt, now) : undefined}
        link={{ label: 'Open Store', go: () => go('store') }}
        empty={
          store
            ? 'Nothing new to show. Games you don’t own appear here after you check prices.'
            : 'Aether can’t check prices yet. Games you don’t own will appear here once it can.'
        }
      >
        {storeRow(store?.games ?? []).map((game) => (
          <StoreCard key={game.id} game={game} open={() => openInStore(game)} />
        ))}
      </GameRow>

      <GameRow
        title="From your library"
        link={{ label: gameCount ? `See all ${gameCount}` : 'Open library', go: () => go('library') }}
        empty="No installed games found. Games you install will appear here."
      >
        {libraryRow(library).map((game) => (
          <GameCard key={game.id} game={game} now={now} heading="h3" open={() => open(game)} play={() => play(game)} />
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
