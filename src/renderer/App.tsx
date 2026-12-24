import { useEffect, useRef, useState } from 'react';
import type { AetherBridge, HomeData, LibraryGame } from '../shared/home';
import { TopBar } from './components/TopBar';
import { Home } from './pages/Home';
import { NotReady } from './pages/NotReady';
import type { PageId } from './pages/pages';

const systemClock = () => new Date();

export function App({ bridge, clock = systemClock }: { bridge: AetherBridge; clock?: () => Date }) {
  const [page, setPage] = useState<PageId>('home');
  const [home, setHome] = useState<HomeData | null>(null);
  const [now, setNow] = useState(clock);
  const [message, setMessage] = useState('');
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    bridge.getHome().then(
      (data) => current && setHome(data),
      () => current && setMessage('Aether couldn’t load your home page. Close Aether and open it again.'),
    );
    return () => {
      current = false;
    };
  }, [bridge]);

  // Keeps the greeting and "yesterday" right if Aether is left open.
  useEffect(() => {
    setNow(clock());
    const timer = setInterval(() => setNow(clock()), 60_000);
    return () => clearInterval(timer);
  }, [clock]);

  const go = (next: PageId) => {
    setPage(next);
    setMessage('');
    scroller.current?.scrollTo(0, 0);
  };

  const play = async (game: LibraryGame) => {
    setMessage('');
    try {
      const result = await bridge.play(game.id);
      setMessage(result.ok ? `Starting ${game.name}` : result.message);
    } catch {
      setMessage(`${game.name} didn’t start. Try again, or start it from its store.`);
    }
  };

  return (
    <div className="app">
      <TopBar page={page} go={go} />
      <div className="scroller" ref={scroller}>
        {page !== 'home' ? <NotReady page={page} /> : home && <Home data={home} now={now} go={go} play={play} />}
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
