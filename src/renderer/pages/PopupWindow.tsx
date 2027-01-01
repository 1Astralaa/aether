import { useEffect, useRef, useState } from 'react';
import type { AchievementPopup, AetherBridge, PopupBridge } from '../../shared/home';
import { dressIn } from '../lib/own-theme';
import { themeToday, type Look } from '../../shared/seasons';
import { DEFAULT_THEME } from '../../shared/themes';
import { Picture } from '../components/Achievements';
import { POPUP_TIME } from '../lib/popup';
import { useWindowsIsDark } from '../lib/windows-theme';

/** The small window in the corner of the screen. It shows each achievement in turn, then Aether closes it. */
export function PopupWindow({ bridge, popups }: { bridge: AetherBridge; popups: PopupBridge }) {
  const [look, setLook] = useState<Look | null>(null);
  const [shown, setShown] = useState<{ popup: AchievementPopup; number: number } | null>(null);
  const started = useRef(false);
  const windowsIsDark = useWindowsIsDark();

  useEffect(() => {
    // Asking takes one off the list, so it must only start once.
    if (started.current) return;
    started.current = true;
    const next = async (number: number) => {
      const popup = await popups.nextPopup().catch(() => null);
      setShown(popup && { popup, number });
      if (popup) setTimeout(() => void next(number + 1), POPUP_TIME);
    };
    const start = (saved: Look) => {
      setLook(saved);
      void next(0);
    };
    bridge.getSettings().then(start, () => start({ theme: DEFAULT_THEME }));
  }, [bridge, popups]);

  if (!look || !shown) return null;
  return (
    <div className="popup-window" {...dressIn(themeToday(look, windowsIsDark, new Date()))}>
      <PopupCard key={shown.number} popup={shown.popup} />
    </div>
  );
}

export function PopupCard({ popup: { title, description, game, picture, price } }: { popup: AchievementPopup }) {
  return (
    <div className="popup" role="status">
      {price ? <PricePicture src={picture} /> : <Picture src={picture} unlocked />}
      <div className="popup-text">
        <p className="popup-game">{game}</p>
        <p className="popup-title">{title}</p>
        {description && <p className="popup-description">{description}</p>}
      </div>
    </div>
  );
}

/** The game's cover, or a price tag if there isn't one. */
function PricePicture({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) return <img className="popup-cover" src={src} alt="" draggable={false} onError={() => setBroken(true)} />;
  return (
    <span className="achievement-picture" data-unlocked="true">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01" />
      </svg>
    </span>
  );
}
