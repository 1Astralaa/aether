import { useCallback, useEffect, useRef, useState } from 'react';
import { STORE_NAMES, type HomeData, type MakerCheck, type StoreGame, type StoreMaker } from '../../shared/home';
import { StoreCard } from '../components/StoreCard';
import { nameList } from '../lib/game';
import { bestPrice, soldOn } from '../lib/store';

interface Props {
  /** As a store writes it. */
  name: string;
  store: HomeData['store'];
  online: boolean;
  /** What is already saved. */
  load: (name: string) => Promise<StoreMaker>;
  /** Asks the stores. `next` carries on from the last ones. Null if that didn't work. */
  find: (name: string, next: boolean) => Promise<MakerCheck | null>;
  /** Changes each time the stores' lists are loaded, because that can forget these games. */
  loads: number;
  back: () => void;
  open: (game: StoreGame) => void;
}

/** One developer or publisher: what Steam says about them, and their games for sale. */
export function Maker({ name, store, online, load, find, loads, back, open }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  // Tells a screen reader that the page changed, and starts keyboard use from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const [maker, setMaker] = useState<StoreMaker | null>(null);
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState(online);
  const [problem, setProblem] = useState('');
  const current = useRef(true);
  useEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);

  const ask = useCallback(
    async (next: boolean) => {
      setAsking(true);
      setProblem('');
      const found = await find(name, next);
      if (!current.current) return;
      if (found) {
        setMaker(found.maker);
        setMore(found.more.length > 0);
      }
      setProblem(found ? found.message : 'Aether couldn’t load the stores.');
      setAsking(false);
    },
    [name, find],
  );

  useEffect(() => {
    // An answer from the stores has everything this does, so it is never replaced by it.
    load(name).then((saved) => current.current && setMaker((newer) => newer ?? saved), () => {});
    if (online) void ask(false);
    else setAsking(false);
  }, [name, online, load, ask, loads]);

  const games = new Map(store?.games.map((game) => [game.id, game]));
  const known = (ids: string[] = []) => ids.flatMap((id) => games.get(id) ?? []);
  const [developed, published] = [known(maker?.developed), known(maker?.published)];
  const none = !developed.length && !published.length;

  return (
    <main className="wide store">
      <button type="button" className="button" onClick={back}>
        Back
      </button>
      <div className="maker-head">
        {maker?.picture && <Picture key={maker.picture} src={maker.picture} />}
        <div>
          <h1 ref={title} tabIndex={-1}>
            {name}
          </h1>
          {maker?.description ? (
            <p className="about">{maker.description}</p>
          ) : (
            !asking && <p>{online ? 'No description found. They come from Steam, and not every developer or publisher has one there.' : 'Aether hasn’t saved a description of them.'}</p>
          )}
        </div>
      </div>

      {!online && <p className="store-note">Aether is Offline. {none ? 'Switch it to Online at the top to see their games.' : 'These are the games it has saved.'}</p>}

      <Games heading="Games they developed" games={developed} open={open} />
      <Games heading="Games they published" games={published} open={open} />

      <div className="store-end">
        <p role="status">{asking ? 'Looking for their games' : online && problem}</p>
        {online && !asking && problem && (
          <button type="button" className="button" onClick={() => ask(false)}>
            Try again
          </button>
        )}
        {online && !asking && !problem && more && (
          <button type="button" className="button" onClick={() => ask(true)}>
            Show more games
          </button>
        )}
        {online && !asking && !problem && !more && (
          <p>{none ? 'None of their games are for sale at the stores Aether can ask.' : 'These are the ones for sale now. Epic can’t be asked for a developer’s or publisher’s games, and Xbox may leave some out.'}</p>
        )}
      </div>
    </main>
  );
}

function Games({ heading, games, open }: { heading: string; games: StoreGame[]; open: (game: StoreGame) => void }) {
  if (!games.length) return null;
  return (
    <section className="maker-games">
      <h2>{heading}</h2>
      <ul className="shop">
        {games.map((game) => (
          <StoreCard
            key={game.id}
            game={game}
            pence={bestPrice(game, [])!.pence}
            line={game.ownedOn.length ? `You own this on ${nameList(game.ownedOn.map((id) => STORE_NAMES[id]))}` : soldOn(game).map((id) => STORE_NAMES[id]).join(', ')}
            open={() => open(game)}
          />
        ))}
      </ul>
    </section>
  );
}

/** Left out if it can't be loaded, such as while Offline. */
function Picture({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? null : <img className="maker-picture" src={src} alt="" onError={() => setBroken(true)} />;
}
