import { STORE_NAMES, type HomeData, type LibraryGame, type StoreGame, type StoreId } from '../../shared/home';
import { Cover } from '../components/Cover';
import { checkedLine, money } from '../lib/home';
import { bestPrice, shopGames, STORE_IDS, storeLines } from '../lib/store';

export interface StoreView {
  /** Only show games from these stores. Empty means all of them. */
  chosen: StoreId[];
  /** The game whose prices are open. */
  openId: string | null;
}

interface Props {
  library: LibraryGame[];
  store: HomeData['store'];
  now: Date;
  query: string;
  clearQuery: () => void;
  view: StoreView;
  setView: (view: StoreView) => void;
  buy: (game: StoreGame, store: StoreId) => void;
}

export function Store({ library, store, now, query, clearQuery, view, setView, buy }: Props) {
  const { chosen, openId } = view;
  const shown = shopGames(store?.games ?? [], chosen, query);

  const choose = (id: StoreId) =>
    setView({ ...view, chosen: chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id] });

  const clear = () => {
    setView({ ...view, chosen: [] });
    clearQuery();
  };

  const tile = (id: StoreId) => {
    const lines = storeLines(id, library, store?.games ?? null);
    const text = (
      <>
        <span className="store-name">{STORE_NAMES[id]}</span>
        {lines.map((line) => (
          <span key={line} className="store-line">
            {line}
          </span>
        ))}
      </>
    );
    // With no prices there is nothing to filter, so the stores are only listed.
    return (
      <li key={id}>
        {store ? (
          <button type="button" className="store-tile" aria-pressed={chosen.includes(id)} onClick={() => choose(id)}>
            {text}
          </button>
        ) : (
          <div className="store-tile">{text}</div>
        )}
      </li>
    );
  };

  return (
    <main className="narrow store">
      <h1>Store</h1>
      <p>{store ? `${checkedLine(store.checkedAt, now)}. Choose a store to see only its games.` : 'One place to compare your stores.'}</p>

      <ul className="store-tiles" aria-label="Stores">
        {STORE_IDS.map(tile)}
      </ul>

      {!store ? (
        <div className="row-empty">Aether can’t check prices yet. Once it can, you’ll see each game’s price at every store here.</div>
      ) : shown.length ? (
        <ul className="shop">
          {shown.map((game) => (
            <ShopGame
              key={game.id}
              game={game}
              chosen={chosen}
              open={openId === game.id}
              toggle={() => setView({ ...view, openId: openId === game.id ? null : game.id })}
              buy={(id) => buy(game, id)}
            />
          ))}
        </ul>
      ) : (
        <div className="row-empty">
          <p>{query.trim() || chosen.length ? 'No games match your search and chosen stores.' : 'No games with prices yet.'}</p>
          {(query.trim() || chosen.length > 0) && (
            <button type="button" className="button" onClick={clear}>
              Show all games
            </button>
          )}
        </div>
      )}
    </main>
  );
}

interface ShopGameProps {
  game: StoreGame;
  chosen: StoreId[];
  open: boolean;
  toggle: () => void;
  buy: (store: StoreId) => void;
}

function ShopGame({ game, chosen, open, toggle, buy }: ShopGameProps) {
  const best = bestPrice(game, chosen);
  if (!best) return null;
  const names = (ids: StoreId[]) => ids.map((id) => STORE_NAMES[id]).join(', ');
  const offers = game.prices.toSorted((a, b) => a.pence - b.pence);
  const offersId = `offers-${game.id}`;
  return (
    <li>
      <h2>
        <button type="button" className="shop-game" aria-expanded={open} aria-controls={open ? offersId : undefined} onClick={toggle}>
          <Cover src={game.cover} name={game.name} />
          <span className="shop-about">
            <span className="shop-name">{game.name}</span>
            <span className="card-quiet">
              {game.ownedOn.length ? `You own this on ${names(game.ownedOn)}` : names(STORE_IDS.filter((id) => game.prices.some(({ store }) => store === id)))}
            </span>
          </span>
          <span className="shop-best">
            <span className="shop-name">{money(best.pence)}</span>
            <span className="card-quiet">{STORE_NAMES[best.store]}</span>
          </span>
        </button>
      </h2>
      {open && (
        <div className="offers" id={offersId}>
          <ul>
            {offers.map(({ store, pence }, index) => (
              <li key={store}>
                <span>{STORE_NAMES[store]}</span>
                <span className="card-price">{money(pence)}</span>
                <button
                  type="button"
                  className={index === 0 ? 'button button-main' : 'button'}
                  aria-label={`Buy ${game.name} from ${STORE_NAMES[store]}`}
                  onClick={() => buy(store)}
                >
                  Buy
                </button>
              </li>
            ))}
          </ul>
          <p className="card-quiet">Buying opens the store’s own page. Aether never handles your payment.</p>
        </div>
      )}
    </li>
  );
}
