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
  online: boolean;
  checking: boolean;
  /** Asks the stores for games with this name, or for what they are showing now if it's empty. */
  check: (words: string) => void;
  buy: (game: StoreGame, store: StoreId) => void;
}

export function Store({ library, store, now, query, clearQuery, view, setView, online, checking, check, buy }: Props) {
  const { chosen, openId } = view;
  const words = query.trim();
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
      <p>{store ? `${checkedLine(store.checkedAt, now)}. Choose a store to see only its games.` : 'Real games and UK prices from the stores’ own sites.'}</p>

      <div className="store-check">
        <button type="button" className="button button-main" aria-disabled={checking || !online} onClick={() => !checking && online && check('')}>
          {checking ? 'Checking the stores' : 'Check prices'}
        </button>
        {words && (
          <button type="button" className="button" aria-disabled={checking || !online} onClick={() => !checking && online && check(words.slice(0, 100))}>
            Search the stores for “{words}”
          </button>
        )}
        <p>
          {online
            ? 'Aether only connects when you press a button here. Epic only shares its free games, and Xbox games appear when you search for one.'
            : 'Aether is Offline. Switch it to Online at the top to check prices.'}
        </p>
      </div>

      <ul className="store-tiles" aria-label="Stores">
        {STORE_IDS.map(tile)}
      </ul>

      {!store ? (
        <div className="row-empty">No prices yet. Check prices to see what the stores are selling, or type a game’s name in the search box to look for it.</div>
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
          <p>{words ? 'None of the games found so far match. Search the stores to look for more.' : chosen.length ? 'No games from the stores you chose.' : 'No games with prices yet.'}</p>
          {(words || chosen.length > 0) && (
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
          <p className="card-quiet">Buy opens the store’s own page in your browser. Prices can change, so check there first. Aether never handles your payment.</p>
        </div>
      )}
    </li>
  );
}
