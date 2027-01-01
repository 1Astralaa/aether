import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { STORE_NAMES, type StoreGame as Game, type StoreId, type StorePage } from '../../shared/home';
import { Cover } from '../components/Cover';
import { Makers } from '../components/Makers';
import { Overlay } from '../components/Overlay';
import { Tags } from '../components/Tags';
import { count, nameList } from '../lib/game';
import { useGameColours, type GameColours } from '../lib/game-colours';
import { checkedLine, money } from '../lib/home';
import { cheapestStores, releaseDay, shortened, soldOn } from '../lib/store';

interface Props {
  game: Game;
  /** Puts the game's colours on its panel, if the owner wants that. */
  dress: (colours: GameColours | null) => CSSProperties | undefined;
  checkedAt: string;
  now: Date;
  online: boolean;
  /** Whether an answer about prices is on its way. */
  asking: boolean;
  /** What went wrong with prices last time, or empty. */
  problem: string;
  load: (gameId: string) => Promise<StorePage>;
  /** Asks the other stores whether they sell it. */
  compare: (gameId: string) => void;
  close: () => void;
  buy: (store: StoreId) => void;
  /** Opens the page in the owner's browser. Missing in the older version, where buying always does. */
  inBrowser?: (store: StoreId) => void;
  /** Stores to connect in Settings before buying from them here. */
  toConnect: StoreId[];
  connect: () => void;
  /** Shows games with this tag in the Store. */
  showTag: (tag: string) => void;
  /** Shows a developer or publisher. Missing in the older version. */
  showMaker?: (name: string) => void;
  /** Whether it's on the wishlist. */
  wished: boolean;
  /** Missing in the older version. */
  setWished?: (on: boolean) => void;
}

const FAILED: StorePage = {
  from: null,
  description: null,
  developers: [],
  publishers: [],
  released: null,
  reviews: null,
  hero: null,
  screenshots: [],
  problem: 'Aether couldn’t load the rest of this page. Close it, then open it again.',
};

const TITLE_ID = 'store-game-title';

/** One game for sale, in front of the page it was opened from: its price at each store, and what a store says about it. */
export function StoreGame({ game, dress, checkedAt, now, online, asking, problem, load, compare, close, buy, inBrowser, toConnect, connect, showTag, showMaker, wished, setWished }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  // Starts keyboard use from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), [game.id]);

  const [page, setPage] = useState<StorePage | null>(null);
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    let current = true;
    const show = (found: StorePage) => current && setPage(found);
    load(game.id).then(show, () => show(FAILED));
    if (online) compare(game.id);
    return () => {
      current = false;
    };
  }, [game.id, online, load, compare]);

  // Waits for the store's own pictures, so the colours change once. The first few are enough.
  const colours = useGameColours(page && [game.cover, page.hero, ...page.screenshots.slice(0, 3)]);

  const stores = soldOn(game);
  const offers = game.prices.toSorted((a, b) => a.pence - b.pence);
  const lowest = cheapestStores(game);
  const from = page?.from ? STORE_NAMES[page.from] : '';
  const description = page?.description ?? '';
  const start = shortened(description);

  return (
    <Overlay labelledBy={TITLE_ID} style={dress(colours)} close={close}>
      <div className="hero">
        <Cover src={page?.hero ?? game.cover} name={game.name} />
      </div>
      <div className="game-head">
        <div>
          <h1 id={TITLE_ID} ref={title} tabIndex={-1}>
            {game.name}
          </h1>
          {page && <Makers developers={page.developers} publishers={page.publishers} show={showMaker} />}
        </div>
        {setWished && (wished || game.ownedOn.length === 0) && (
          <button type="button" className="button wish-button" aria-pressed={wished} onClick={() => setWished(!wished)}>
            {wished ? 'On your wishlist' : 'Add to wishlist'}
          </button>
        )}
      </div>
      {game.tags && game.tags.length > 0 && <Tags tags={game.tags} show={showTag} />}

      <section className="offers" aria-label="Prices">
        <h2>{stores.length > 1 ? `On ${stores.length} stores: ${nameList(stores.map((id) => STORE_NAMES[id]))}` : `Only found on ${STORE_NAMES[stores[0]!]}`}</h2>
        {game.ownedOn.length > 0 && <p>You own this on {nameList(game.ownedOn.map((id) => STORE_NAMES[id]))}.</p>}
        <ul>
          {offers.map(({ store, pence }, index) => (
            <li key={store}>
              <span>
                {STORE_NAMES[store]}
                {lowest.includes(store) && <span className="card-badge">Cheapest</span>}
              </span>
              <span className="card-price">{money(pence)}</span>
              {toConnect.includes(store) ? (
                <button type="button" className={index === 0 ? 'button button-main' : 'button'} onClick={connect}>
                  Connect {STORE_NAMES[store]} to {pence ? 'buy' : 'get it'}
                </button>
              ) : (
                <button
                  type="button"
                  className={index === 0 ? 'button button-main' : 'button'}
                  aria-label={`${pence ? 'Buy' : 'Get'} ${game.name} from ${STORE_NAMES[store]}`}
                  onClick={() => buy(store)}
                >
                  {pence ? 'Buy' : 'Get'}
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="card-quiet" role="status">
          {asking ? 'Checking the other stores' : online && problem ? problem : `${checkedLine(checkedAt, now)}.`}
        </p>
        <p className="card-quiet">
          {!stores.includes('epic') && 'Epic only shares its free games, so it may sell this too. '}
          {inBrowser ? 'Buying opens the store’s own page in a separate window, where you sign in and pay.' : 'Buying opens the store’s own page in your browser.'} Prices can change, so check there first.
        </p>
        {inBrowser && (
          <p className="card-quiet in-browser">
            Open in your browser instead:
            {offers.map(({ store }) => (
              <button key={store} type="button" className="link" aria-label={`Open ${game.name} on ${STORE_NAMES[store]} in your browser`} onClick={() => inBrowser(store)}>
                {STORE_NAMES[store]}
              </button>
            ))}
          </p>
        )}
      </section>

      <section className="game-section">
        <h2>About this game</h2>
        {!page && <p role="status">Loading the description</p>}
        {page?.problem && <p>{page.problem}</p>}
        {description && (
          <>
            <p className="about">{whole ? description : start}</p>
            {start !== description && (
              <button type="button" className="button" aria-expanded={whole} onClick={() => setWhole(!whole)}>
                {whole ? 'Show less' : 'Show more'}
              </button>
            )}
          </>
        )}
        {page && (
          <dl className="facts">
            {page.released && <Fact name="Released" value={releaseDay(page.released)} />}
            {page.reviews && <Fact name={`${from} reviews`} value={`${page.reviews.percent}% positive, from ${count(page.reviews.count)}`} />}
            {description && <Fact name="Description from" value={from} />}
          </dl>
        )}
      </section>

      {page && page.screenshots.length > 0 && (
        <section className="game-section">
          <h2>Pictures</h2>
          <ul className="screenshots">
            {page.screenshots.map((picture, i) => (
              <Screenshot key={picture} picture={picture} label={`${game.name}, picture ${i + 1} of ${page.screenshots.length}`} />
            ))}
          </ul>
        </section>
      )}
    </Overlay>
  );
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Left out if it can't be loaded, such as while Offline. */
function Screenshot({ picture, label }: { picture: string; label: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <li>
      <img className="cover" src={picture} alt={label} loading="lazy" onError={() => setBroken(true)} />
    </li>
  );
}
