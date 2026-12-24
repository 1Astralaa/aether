import { useEffect, useRef } from 'react';
import { STORE_NAMES, type HomeData, type LibraryGame, type StoreGame, type StoreId } from '../../shared/home';
import { Cover } from '../components/Cover';
import { checkedLine, money } from '../lib/home';
import { bestPrice, shopGames, STORE_IDS, storeLines } from '../lib/store';

export interface StoreView {
  /** Only show games from these stores. Empty means all of them. */
  chosen: StoreId[];
  /** Only show games that more than one store sells. */
  several: boolean;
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
  /** Whether an answer from the stores is on its way. */
  asking: boolean;
  /** What went wrong last time, or empty. */
  problem: string;
  /** Loads the start of each store's list. `force` does it even if that was recent. */
  load: (force: boolean) => void;
  /** Loads the next games from these stores, or from every store if there are none. */
  more: (stores: StoreId[]) => void;
  search: (words: string) => void;
  buy: (game: StoreGame, store: StoreId) => void;
}

const SHORTEST_SEARCH = 2;
/** Long enough that a name is only sent once the owner has stopped typing. */
const TYPING_PAUSE = 700;

export function Store({ library, store, now, query, clearQuery, view, setView, online, asking, problem, load, more, search, buy }: Props) {
  const { chosen, several, openId } = view;
  const words = query.trim();
  const shown = shopGames(store?.games ?? [], chosen, query, several);
  const canLoadMore = online && !words && !problem && (store?.more ?? []).some((id) => !chosen.length || chosen.includes(id));
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!online || words.length < SHORTEST_SEARCH) return;
    const timer = setTimeout(() => search(words.slice(0, 100)), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [online, words, search]);

  // Loads more shortly before the end comes into view. This runs again after each load, in case the end is still in view.
  useEffect(() => {
    // Few games are on several stores, so filling the page with them could mean asking for page after page. The owner asks instead.
    if (!canLoadMore || several || asking || !end.current) return;
    const watcher = new IntersectionObserver(([entry]) => entry?.isIntersecting && more(chosen), {
      root: end.current.closest('.scroller'),
      rootMargin: '600px',
    });
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [canLoadMore, several, asking, chosen, more, store]);

  const choose = (id: StoreId) =>
    setView({ ...view, chosen: chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id] });

  const clear = () => {
    setView({ ...view, chosen: [], several: false });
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
    <main className="wide store">
      <div className="store-head">
        <div>
          <h1>Store</h1>
          <p>{store ? `${checkedLine(store.checkedAt, now)}. Choose a store to see only its games.` : 'Real games and UK prices from the stores’ own sites.'}</p>
        </div>
        {online && store && (
          <button type="button" className="button" aria-disabled={asking} onClick={() => !asking && load(true)}>
            Refresh
          </button>
        )}
      </div>

      <ul className="store-tiles" aria-label="Stores">
        {STORE_IDS.map(tile)}
      </ul>

      {store && (
        <div className="store-filter">
          <button type="button" className="chip" aria-pressed={several} onClick={() => setView({ ...view, several: !several })}>
            On more than one store <span>{shopGames(store.games, chosen, query, true).length}</span>
          </button>
          {several && <p>This only covers games loaded so far. Two stores’ copies are matched by name, so some may be missed.</p>}
        </div>
      )}

      {!online && <p className="store-note">Aether is Offline. {store ? 'These are the games it saved last time.' : 'Switch it to Online at the top to see games.'}</p>}

      {shown.length > 0 && (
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
      )}

      {!shown.length && !asking && store && (
        <div className="row-empty">
          <p>{several ? 'None of the games loaded so far are on more than one store.' : words ? 'No games match your search and chosen stores.' : 'No games from the stores you chose.'}</p>
          <button type="button" className="button" onClick={clear}>
            Show all games
          </button>
        </div>
      )}

      <div ref={end} className="store-end">
        <p role="status">{asking ? (words ? 'Searching the stores' : 'Loading games') : online && problem}</p>
        {problem && !asking && online && (
          <button type="button" className="button" onClick={() => (words ? search(words.slice(0, 100)) : load(false))}>
            Try again
          </button>
        )}
        {several && canLoadMore && !asking && (
          <button type="button" className="button" onClick={() => more(chosen)}>
            Look for more
          </button>
        )}
        {shown.length > 0 && !asking && !canLoadMore && <p>Epic only shares its free games, so most of its games can’t be shown here.</p>}
      </div>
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
    <>
      <li>
        <button type="button" className="store-card" aria-expanded={open} aria-controls={open ? offersId : undefined} onClick={toggle}>
          <Cover src={game.cover} name={game.name} />
          <span className="card-text">
            <span className="card-name">{game.name}</span>
            <span className="card-price">{money(best.pence)}</span>
            <span className="card-quiet">
              {game.ownedOn.length ? `You own this on ${names(game.ownedOn)}` : names(STORE_IDS.filter((id) => game.prices.some(({ store }) => store === id)))}
            </span>
          </span>
        </button>
      </li>
      {open && (
        <li className="offers" id={offersId}>
          <h2>{game.name}</h2>
          <ul>
            {offers.map(({ store, pence }, index) => (
              <li key={store}>
                <span>{STORE_NAMES[store]}</span>
                <span className="card-price">{money(pence)}</span>
                <button
                  type="button"
                  className={index === 0 ? 'button button-main' : 'button'}
                  aria-label={`${pence ? 'Buy' : 'Get'} ${game.name} from ${STORE_NAMES[store]}`}
                  onClick={() => buy(store)}
                >
                  {pence ? 'Buy' : 'Get'}
                </button>
              </li>
            ))}
          </ul>
          <p className="card-quiet">This opens the store’s own page in your browser. Prices can change, so check there first. Aether never handles your payment.</p>
        </li>
      )}
    </>
  );
}
