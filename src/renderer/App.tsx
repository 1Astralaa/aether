import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AetherBridge, HomeData, LibraryGame, LibraryScan, StoreGame, StoreId } from '../shared/home';
import { cardId } from './components/GameCard';
import { TopBar } from './components/TopBar';
import { foundLine } from './lib/library';
import { Game } from './pages/Game';
import { Home } from './pages/Home';
import { Library, type LibraryView } from './pages/Library';
import { NotReady } from './pages/NotReady';
import type { PageId } from './pages/pages';
import { Settings } from './pages/Settings';
import { Store, type StoreView } from './pages/Store';

const systemClock = () => new Date();

/** An open game, and where to return to afterwards. */
interface OpenGame {
  id: string;
  scrollTop: number;
}

export function App({ bridge, clock = systemClock }: { bridge: AetherBridge; clock?: () => Date }) {
  const [page, setPage] = useState<PageId>('home');
  const [openGame, setOpenGame] = useState<OpenGame | null>(null);
  const [scan, setScan] = useState<LibraryScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [store, setStore] = useState<HomeData['store']>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<LibraryView>({ kind: 'game', sort: 'recent' });
  const [storeView, setStoreView] = useState<StoreView>({ chosen: [], openId: null });
  const [now, setNow] = useState(clock);
  const [message, setMessage] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const returnTo = useRef<OpenGame | null>(null);

  useEffect(() => {
    let current = true;
    Promise.all([bridge.getLibrary(), bridge.getStore()]).then(
      ([library, offers]) => {
        if (!current) return;
        setScan(library);
        setStore(offers);
      },
      () => current && setMessage('Aether couldn’t load your library. Close Aether and open it again.'),
    );
    return () => {
      current = false;
    };
  }, [bridge]);

  // Picks up games installed or played while Aether was in the background.
  useEffect(() => {
    const refresh = () => {
      setNow(clock());
      bridge.scan().then(setScan, () => {});
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [bridge, clock]);

  // Keeps the greeting and "yesterday" right if Aether is left open.
  useEffect(() => {
    setNow(clock());
    const timer = setInterval(() => setNow(clock()), 60_000);
    return () => clearInterval(timer);
  }, [clock]);

  // Going back from a game returns to the same place, with the same game selected.
  useLayoutEffect(() => {
    if (openGame || !returnTo.current) return;
    const { id, scrollTop } = returnTo.current;
    returnTo.current = null;
    document.getElementById(cardId(id))?.focus({ preventScroll: true });
    scroller.current?.scrollTo(0, scrollTop);
  }, [openGame]);

  const go = useCallback((next: PageId) => {
    setPage(next);
    setOpenGame(null);
    setMessage('');
    scroller.current?.scrollTo(0, 0);
  }, []);

  const search = (words: string) => {
    setQuery(words);
    // The Store searches its own games, once it has some.
    if (page === 'store' && store) return;
    if (page !== 'library' || openGame) go('library');
  };

  const open = (game: LibraryGame) => {
    setOpenGame({ id: game.id, scrollTop: scroller.current?.scrollTop ?? 0 });
    setMessage('');
    scroller.current?.scrollTo(0, 0);
  };

  const back = () => {
    returnTo.current = openGame;
    setOpenGame(null);
  };

  const play = async (game: LibraryGame) => {
    setMessage('');
    try {
      setMessage((await bridge.play(game.id)).message);
    } catch {
      setMessage(`${game.name} didn’t start. Try again, or start it from its store.`);
    }
  };

  const openInStore = (game: StoreGame) => {
    setQuery('');
    setStoreView({ chosen: [], openId: game.id });
    go('store');
  };

  const buy = async (game: StoreGame, from: StoreId) => {
    setMessage('');
    try {
      setMessage((await bridge.buy(game.id, from)).message);
    } catch {
      setMessage(`The page for ${game.name} didn’t open. Try again.`);
    }
  };

  const startScan = async () => {
    setScanning(true);
    setMessage('');
    try {
      const result = await bridge.scan();
      setScan(result);
      setNow(clock());
      setMessage(`Scan finished: ${foundLine(result)}.`);
    } catch {
      setMessage('The scan didn’t finish. Try again.');
    } finally {
      setScanning(false);
    }
  };

  const renderPage = () => {
    if (page === 'changelog') return <NotReady page={page} />;
    if (!scan) return null;
    const game = openGame && scan.games.find(({ id }) => id === openGame.id);
    if (game) return <Game game={game} now={now} back={back} play={() => play(game)} />;
    if (page === 'settings') return <Settings scan={scan} scanning={scanning} now={now} startScan={startScan} />;
    if (page === 'library') {
      return (
        <Library
          scan={scan}
          now={now}
          query={query}
          clearQuery={() => setQuery('')}
          view={view}
          setView={setView}
          open={open}
          play={play}
          goToSettings={() => go('settings')}
        />
      );
    }
    if (page === 'store') {
      return (
        <Store
          library={scan.games}
          store={store}
          now={now}
          query={query}
          clearQuery={() => setQuery('')}
          view={storeView}
          setView={setStoreView}
          buy={buy}
        />
      );
    }
    return <Home data={{ library: scan.games, store }} now={now} go={go} open={open} openInStore={openInStore} play={play} />;
  };

  return (
    <div className="app">
      <TopBar page={page} go={go} query={query} search={search} />
      <div className="scroller" ref={scroller}>
        {renderPage()}
      </div>
      <div role="status" className="message">
        {message && (
          <div>
            <span>{message}</span>
            <button type="button" onClick={() => setMessage('')}>
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
