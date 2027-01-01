import { useEffect, useState } from 'react';
import logo from '../../../assets/mascot-logo.svg';
import type { AetherBridge, AetherSettings, UpdateBridge, UpdateState } from '../../shared/home';
import { dressIn } from '../lib/own-theme';
import { seasonOn, themeToday, type Look } from '../../shared/seasons';
import { DEFAULT_THEME } from '../../shared/themes';
import { Journey } from '../components/Journey';
import { SeasonNow } from '../components/Hat';
import { Wearing } from '../components/Outfit';
import { useWindowsIsDark } from '../lib/windows-theme';

/** The small window shown while Aether updates. */
export function Updating({ bridge, updates }: { bridge: AetherBridge; updates: UpdateBridge }) {
  const [look, setLook] = useState<(Look & Pick<AetherSettings, 'wearing'>) | null>(null);
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [stuck, setStuck] = useState(false);
  const windowsIsDark = useWindowsIsDark();

  useEffect(() => {
    bridge.getSettings().then(setLook, () => setLook({ theme: DEFAULT_THEME }));
  }, [bridge]);

  useEffect(() => {
    const ask = () => void updates.getUpdate().then(setUpdate, () => {});
    ask();
    const timer = setInterval(ask, 200);
    return () => clearInterval(timer);
  }, [updates]);

  if (!look || !update) return null;
  const now = new Date();
  const failed = update.step === 'failed';
  const heading = failed ? 'Aether didn’t update' : update.step === 'installing' ? 'Installing' : `Downloading Aether ${update.available ?? ''}`.trim();
  return (
    <main className="app updating" {...dressIn(themeToday(look, windowsIsDark, now))}>
      {failed ? <img src={logo} alt="" /> : <SeasonNow value={(look.seasonal && seasonOn(now)?.season) || null}><Wearing value={look.wearing ?? []}><Journey label="Download" value={update.percent} now={now} /></Wearing></SeasonNow>}
      <h1 role="status">{heading}</h1>
      {failed ? (
        <>
          <p role="alert">{stuck ? 'Aether’s window didn’t open. Close this one, then open Aether again.' : update.problem}</p>
          <button type="button" className="button" onClick={() => updates.leaveUpdate().catch(() => setStuck(true))}>
            Open Aether
          </button>
        </>
      ) : (
        <p>{update.step === 'installing' ? 'This window closes, then Aether opens again.' : `${update.percent}%`}</p>
      )}
    </main>
  );
}
