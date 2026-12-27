import { useEffect, useRef, useState } from 'react';
import type { AchievementPopup, AetherBridge, PopupBridge } from '../../shared/home';
import { DEFAULT_THEME, themeInUse, type ThemeChoice } from '../../shared/themes';
import { Picture } from '../components/Achievements';
import { POPUP_TIME } from '../lib/popup';
import { useWindowsIsDark } from '../lib/windows-theme';

/** The small window in the corner of the screen. It shows each achievement in turn, then Aether closes it. */
export function PopupWindow({ bridge, popups }: { bridge: AetherBridge; popups: PopupBridge }) {
  const [choice, setChoice] = useState<ThemeChoice | null>(null);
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
    const start = (theme: ThemeChoice) => {
      setChoice(theme);
      void next(0);
    };
    bridge.getSettings().then(({ theme }) => start(theme), () => start(DEFAULT_THEME));
  }, [bridge, popups]);

  if (!choice || !shown) return null;
  return (
    <div className="popup-window" data-theme={themeInUse(choice, windowsIsDark).id}>
      <PopupCard key={shown.number} popup={shown.popup} />
    </div>
  );
}

export function PopupCard({ popup: { title, description, game, picture } }: { popup: AchievementPopup }) {
  return (
    <div className="popup" role="status">
      <Picture src={picture} unlocked />
      <div className="popup-text">
        <p className="popup-game">{game}</p>
        <p className="popup-title">{title}</p>
        {description && <p className="popup-description">{description}</p>}
      </div>
    </div>
  );
}
