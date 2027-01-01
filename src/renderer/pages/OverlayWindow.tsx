import { useEffect, useState } from 'react';
import type { AetherBridge, AetherSettings, OverlayBridge, OverlayView } from '../../shared/home';
import { dressIn } from '../lib/own-theme';
import { seasonOn, themeToday, type Look } from '../../shared/seasons';
import { DEFAULT_THEME } from '../../shared/themes';
import { Cover } from '../components/Cover';
import { Critter } from '../components/Critter';
import { SeasonNow } from '../components/Hat';
import { Wearing } from '../components/Outfit';
import { Progress } from '../components/Progress';
import { SongPlaying } from '../components/SongPlaying';
import { percent, statusLine, timeLeft, useDownloads } from '../lib/downloads';
import { clockTime } from '../lib/game';
import { playingFor, today } from '../lib/overlay';
import { useSong, type Music } from '../lib/song';
import { useWindowsIsDark } from '../lib/windows-theme';

/** How it looks, and what Nimbus has on. */
type Dressed = Look & Pick<AetherSettings, 'wearing'>;

/** How many downloads show before the rest become a number. */
const MOST = 3;
const nothing = async () => {};

/** The see-through window that opens over a game. */
export function OverlayWindow({ bridge, overlay }: { bridge: AetherBridge; overlay: OverlayBridge }) {
  const [shown, setShown] = useState<{ view: OverlayView; look: Dressed } | null>(null);
  const windowsIsDark = useWindowsIsDark();

  useEffect(() => {
    const look = bridge.getSettings().catch((): Dressed => ({ theme: DEFAULT_THEME }));
    Promise.all([overlay.getOverlay(), look]).then(
      ([view, look]) => view && setShown({ view, look }),
      () => overlay.closeOverlay(false),
    );
  }, [bridge, overlay]);

  // The window only appears once this is drawn, so it never flashes up empty.
  useEffect(() => {
    if (shown) void overlay.showOverlay();
  }, [overlay, shown]);

  if (!shown) return null;
  const theme = dressIn(themeToday(shown.look, windowsIsDark, new Date()));
  return (
    <div data-theme={theme['data-theme']} style={{ ...theme.style, height: '100%' }}>
      <SeasonNow value={(shown.look.seasonal && seasonOn(new Date())?.season) || null}>
        <Wearing value={shown.look.wearing ?? []}>
          <GameOverlay bridge={bridge} music={overlay} view={shown.view} close={(toAether) => void overlay.closeOverlay(toAether)} />
        </Wearing>
      </SeasonNow>
    </div>
  );
}

interface Props {
  bridge: AetherBridge;
  music: Music;
  view: OverlayView;
  close: (toAether: boolean) => void;
  clock?: () => Date;
}

const systemClock = () => new Date();

export function GameOverlay({ bridge, music, view: { game, shortcut }, close, clock = systemClock }: Props) {
  const [now, setNow] = useState(clock);
  const downloads = useDownloads(bridge, nothing, false);
  const { song, problem, press } = useSong(music);

  useEffect(() => {
    const timer = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(timer);
  }, [clock]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const playing = game && playingFor(game.since, now);
  const more = downloads.length - MOST;
  return (
    <div className="in-game" onClick={(event) => event.target === event.currentTarget && close(false)}>
      <div className="in-game-stack">
        {/* He only wanders while this is open, so a game never pays for it. */}
        <div className="in-game-nimbus">
          <Critter now={now} busy={false} roams music={song?.playing} />
        </div>
        <div className="in-game-panel" role="dialog" aria-modal="true" aria-label="Aether overlay">
          <h1>{clockTime(now.toISOString())}</h1>
          <p>{today(now)}</p>

          <section className="in-game-part" aria-labelledby="in-game-now">
            <h2 id="in-game-now">Now playing</h2>
            {game ? (
              <div className="in-game-playing">
                <Cover src={game.cover} name={game.name} />
                <div>
                  <p className="in-game-name">{game.name}</p>
                  {playing && <p className="in-game-time">{playing}</p>}
                </div>
              </div>
            ) : (
              <p className="card-quiet">What’s behind this isn’t a game in your library.</p>
            )}
          </section>

          {song && <SongPlaying song={song} problem={problem} press={(on, button) => void press(on, button)} />}

          <section className="in-game-part" aria-labelledby="in-game-downloads">
            <h2 id="in-game-downloads">Downloads</h2>
            {downloads.slice(0, MOST).map((download) => {
              const done = percent(download);
              const left = timeLeft(download);
              return (
                <div key={download.id} className="in-game-download">
                  <p>
                    <span className="card-name">{download.name}</span>
                    <span>{done === null ? '' : `${done}%`}</span>
                  </p>
                  <Progress label={`${download.name} download`} value={done} />
                  <p className="card-quiet">
                    <span>{statusLine(download)}</span>
                    {left && <span>{left} left</span>}
                  </p>
                </div>
              );
            })}
            {more > 0 && <p className="card-quiet">And {more} more in Aether.</p>}
            {!downloads.length && <p className="card-quiet">Nothing is downloading.</p>}
          </section>

          <div className="in-game-foot">
            <div className="in-game-buttons">
              <button type="button" className="button button-main" autoFocus onClick={() => close(false)}>
                {game ? 'Back to game' : 'Close'}
              </button>
              <button type="button" className="button" onClick={() => close(true)}>
                Go to Aether
              </button>
            </div>
            <p className="card-quiet in-game-hint">{shortcut} or Esc closes this.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
