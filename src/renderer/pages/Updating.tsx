import { useEffect, useState } from 'react';
import logo from '../../../assets/mascot-logo.svg';
import type { AetherBridge, UpdateBridge, UpdateState } from '../../shared/home';
import { DEFAULT_THEME, themeInUse, type ThemeChoice } from '../../shared/themes';
import { Progress } from '../components/Progress';
import { useWindowsIsDark } from '../lib/windows-theme';

/** The small window shown while Aether updates. */
export function Updating({ bridge, updates }: { bridge: AetherBridge; updates: UpdateBridge }) {
  const [choice, setChoice] = useState<ThemeChoice | null>(null);
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [stuck, setStuck] = useState(false);
  const windowsIsDark = useWindowsIsDark();

  useEffect(() => {
    bridge.getSettings().then(({ theme }) => setChoice(theme), () => setChoice(DEFAULT_THEME));
  }, [bridge]);

  useEffect(() => {
    const look = () => void updates.getUpdate().then(setUpdate, () => {});
    look();
    const timer = setInterval(look, 200);
    return () => clearInterval(timer);
  }, [updates]);

  if (!choice || !update) return null;
  const failed = update.step === 'failed';
  const heading = failed ? 'Aether didn’t update' : update.step === 'installing' ? 'Installing' : `Downloading Aether ${update.available ?? ''}`.trim();
  return (
    <main className="app updating" data-theme={themeInUse(choice, windowsIsDark).id}>
      <img src={logo} alt="" />
      <h1 role="status">{heading}</h1>
      {failed ? (
        <>
          <p role="alert">{stuck ? 'Aether’s window didn’t open. Close this one, then open Aether again.' : update.problem}</p>
          <button type="button" className="button" onClick={() => updates.leaveUpdate().catch(() => setStuck(true))}>
            Open Aether
          </button>
        </>
      ) : (
        <>
          <Progress label="Download" value={update.percent} />
          <p>{update.step === 'installing' ? 'This window closes, then Aether opens again.' : `${update.percent}%`}</p>
        </>
      )}
    </main>
  );
}
