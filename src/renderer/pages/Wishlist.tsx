import { useId, useState, type FormEvent } from 'react';
import { STORE_NAMES, type FreeGame, type Wish, type WishAlert, type Wishlist as Wishes } from '../../shared/home';
import { Cover } from '../components/Cover';
import { EmptyPage } from '../components/Mascot';
import { storeCardId } from '../components/StoreCard';
import { Switch } from '../components/Switch';
import { nameList } from '../lib/game';
import { checkedLine, money } from '../lib/home';
import { freeUntil, inOrder, isReached, percentLess, readPrice, sinceAdded, typedPrice } from '../lib/wishlist';

interface Props {
  wishlist: Wishes;
  /** The ids of games that got cheaper since the owner last looked. */
  justCheaper: number[];
  now: Date;
  online: boolean;
  checking: boolean;
  check: () => void;
  open: (gameId: string) => void;
  /** Gives false if it couldn't be saved. */
  setAlert: (id: number, alert: WishAlert) => Promise<boolean>;
  remove: (id: number, name: string) => void;
  setPopups: (on: boolean) => void;
  setFreePopups: (on: boolean) => void;
  goToStore: () => void;
}

/** The games the owner wants, what they cost now, and when to say that one costs less. */
export function Wishlist({ wishlist: { games, checkedAt, popups, free, freePopups }, justCheaper, now, online, checking, check, open, setAlert, remove, setPopups, setFreePopups, goToStore }: Props) {
  return (
    <main className="wide wishlist">
      <div className="store-head">
        <div>
          <h1>Wishlist</h1>
          <p>{checkedAt ? `${checkedLine(checkedAt, now)}. Aether checks every 6 hours while it’s open and Online.` : 'Games you want, and an alert when one gets cheaper.'}</p>
        </div>
        {online && (
          <button type="button" className="button" aria-disabled={checking} onClick={() => !checking && check()}>
            {checking ? 'Checking' : 'Check prices'}
          </button>
        )}
      </div>

      {!online && <p className="store-note">Aether is Offline, so it can’t check prices or tell you about new ones or free games. Switch it to Online at the top.</p>}

      <section className="wish-free" aria-labelledby="free-title">
        <h2 id="free-title">Free on Epic</h2>
        {free.length > 0 ? (
          <ul>
            {free.map((game) => (
              <FreeRow key={game.game} free={game} now={now} open={open} wished={games.some((wish) => wish.game === game.game)} />
            ))}
          </ul>
        ) : (
          <p className="card-quiet">Nothing that Aether knows of right now. Epic usually gives a game away every Thursday.</p>
        )}
        <div className="setting">
          <p>
            <strong>Pop-up when Epic gives a game away</strong>
            <span className="setting-note">For any game, even if it isn’t on your wishlist. It waits until you’ve finished playing.</span>
          </p>
          <Switch label="Pop-up when Epic gives a game away" on={freePopups} change={setFreePopups} />
        </div>
      </section>

      <h2 className="wish-title">Games you want</h2>
      {games.length > 0 ? (
        <>
          <div className="setting">
            <p>
              <strong>Pop-up when a game gets cheaper</strong>
              <span className="setting-note">Shows in the corner of your screen, but never while you’re playing. The Wishlist button at the top shows a number either way.</span>
            </p>
            <Switch label="Pop-up when a game gets cheaper" on={popups} change={setPopups} />
          </div>
          <ul>
            {inOrder(games, justCheaper).map((wish) => (
              <WishRow key={wish.id} wish={wish} isNew={justCheaper.includes(wish.id)} open={open} setAlert={(alert) => setAlert(wish.id, alert)} remove={() => remove(wish.id, wish.name)} />
            ))}
          </ul>
        </>
      ) : (
        <EmptyPage>
          <p>Your wishlist is empty. Open a game in the Store, then press Add to wishlist.</p>
          <button type="button" className="button" onClick={goToStore}>
            Go to the Store
          </button>
        </EmptyPage>
      )}
      <p className="library-note">
        Aether can check prices at Steam, GOG and Xbox. Epic doesn’t share the prices of games it sells, so you’ll only hear from Epic when it gives a game away. Your wishlist stays in Aether, apart from the ones in Steam and other stores.
      </p>
    </main>
  );
}

function FreeRow({ free: { game, name, cover, ends, ownedOn }, now, open, wished }: { free: FreeGame; now: Date; open: (gameId: string) => void; wished: boolean }) {
  return (
    <li className="free-game">
      <div className="wish-cover">
        <Cover src={cover} name={name} />
      </div>
      <div>
        <h3 className="card-name">
          <button type="button" className="link" id={wished ? undefined : storeCardId(game)} onClick={() => open(game)}>
            {name}
          </button>
        </h3>
        <p className="card-quiet">{freeUntil(ends, now)}</p>
        {ownedOn.length > 0 && <p className="card-quiet">You own this on {nameList(ownedOn.map((store) => STORE_NAMES[store]))}</p>}
      </div>
      {!ownedOn.includes('epic') && (
        <button type="button" className="button button-main" aria-label={`Get it: ${name}`} onClick={() => open(game)}>
          Get it
        </button>
      )}
    </li>
  );
}

function WishRow({ wish, isNew, open, setAlert, remove }: { wish: Wish; isNew: boolean; open: (gameId: string) => void; setAlert: (alert: WishAlert) => Promise<boolean>; remove: () => void }) {
  const { game, name, cover, prices, ownedOn } = wish;
  const [lowest] = prices;
  const same = prices.filter(({ pence }) => pence === lowest?.pence).map(({ store }) => STORE_NAMES[store]);
  const others = prices.slice(same.length);
  const less = sinceAdded(wish);
  const reached = isReached(wish);
  return (
    <li className="wish">
      <div className="wish-cover">
        <Cover src={cover} name={name} />
      </div>
      <div>
        <h2 className="card-name">
          {game ? (
            <button type="button" className="link" id={storeCardId(game)} onClick={() => open(game)}>
              {name}
            </button>
          ) : (
            name
          )}
        </h2>
        {ownedOn.length > 0 ? <p className="card-quiet">You own this on {nameList(ownedOn.map((store) => STORE_NAMES[store]))}</p> : less && <p className="card-quiet">{less}</p>}
        {reached ? (
          <span className="card-badge" data-reached="true">
            At your price
          </span>
        ) : (
          isNew && <span className="card-badge">Just got cheaper</span>
        )}
      </div>
      <div className="wish-prices">
        {lowest ? (
          <>
            <p className="card-price">
              {percentLess(lowest) > 0 && (
                <span className="card-badge">
                  <span aria-hidden="true">−</span>
                  {percentLess(lowest)}%<span className="unseen"> off</span>
                </span>
              )}
              {money(lowest.pence)}
              {lowest.was !== null && (
                <>
                  <span className="unseen"> was </span>
                  <s>{money(lowest.was)}</s>
                </>
              )}
            </p>
            <p className="card-quiet">On {nameList(same)}</p>
            {others.length > 0 && <p className="card-quiet">{others.map(({ store, pence }) => `${STORE_NAMES[store]} ${money(pence)}`).join(', ')}</p>}
          </>
        ) : (
          <p className="card-quiet">No price at Steam, GOG or Xbox now. Aether keeps looking.</p>
        )}
      </div>
      <div className="wish-alert">
        {ownedOn.length > 0 ? <p>No alerts, because you own it.</p> : <AlertChoice wish={wish} setAlert={setAlert} />}
        <button type="button" className="link" aria-label={`Remove ${name} from your wishlist`} onClick={remove}>
          Remove
        </button>
      </div>
    </li>
  );
}

/** Choosing a price shows a field for it. Nothing changes until that is set. */
function AlertChoice({ wish: { name, alert }, setAlert }: { wish: Wish; setAlert: (alert: WishAlert) => Promise<boolean> }) {
  const id = useId();
  const saved = alert.kind === 'price' ? typedPrice(alert.pence) : '';
  const [choosing, setChoosing] = useState(false);
  const [typed, setTyped] = useState(saved);
  const [problem, setProblem] = useState('');
  const kind = choosing ? 'price' : alert.kind;

  const choose = (next: string) => {
    setProblem('');
    setChoosing(next === 'price');
    if (next === 'price') setTyped(saved);
    else void setAlert({ kind: next === 'off' ? 'off' : 'drop' });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const pence = readPrice(typed);
    if (pence === null) return setProblem('Type a price in pounds, such as 9.99.');
    setProblem('');
    if (await setAlert({ kind: 'price', pence })) {
      setChoosing(false);
      setTyped(typedPrice(pence));
    }
  };

  return (
    <>
      <label htmlFor={id}>
        Tell me<span className="unseen"> about {name}</span>
      </label>
      <select id={id} value={kind} onChange={(event) => choose(event.target.value)}>
        <option value="drop">Each time it gets cheaper</option>
        <option value="price">At my price or less</option>
        <option value="off">Never</option>
      </select>
      {kind === 'price' && (
        <form onSubmit={submit}>
          <span aria-hidden="true">£</span>
          <input
            type="text"
            inputMode="decimal"
            className="name-field wish-price"
            aria-label={`Your price for ${name}, in pounds`}
            aria-invalid={problem !== ''}
            aria-describedby={problem ? `${id}-problem` : undefined}
            maxLength={8}
            autoComplete="off"
            autoFocus={choosing}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setProblem('');
            }}
          />
          {(choosing || typed !== saved) && (
            <button type="submit" className="button button-main">
              Set
            </button>
          )}
        </form>
      )}
      {problem && (
        <p id={`${id}-problem`} role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
