import { useEffect, useRef, useState } from 'react';
import type { AetherBridge, GameKind, RunningGame } from '../../shared/home';
import { duration } from './home';

const LOOK_EVERY = 3000;

/** Looks for running games every few seconds while the window can be seen. `ended` is told when any have closed since the last look, and `looked` after every look. */
export function useRunning(bridge: AetherBridge, ended: () => Promise<void>, looked: () => Promise<void>): RunningGame[] {
  const [running, setRunning] = useState<RunningGame[]>([]);
  const latest = useRef({ ended, looked });
  useEffect(() => {
    latest.current = { ended, looked };
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current = true;
    let before: RunningGame[] = [];
    const look = async () => {
      clearTimeout(timer);
      if (document.hidden || !bridge.getRunning) return;
      try {
        const found = await bridge.getRunning();
        if (!current) return;
        const gone = before.some(({ id }) => !found.some((game) => game.id === id));
        // Most looks find nothing new, and then nothing needs drawing again.
        if (JSON.stringify(found) !== JSON.stringify(before)) setRunning(found);
        before = found;
        if (gone) latest.current.ended().catch(() => {});
        latest.current.looked().catch(() => {});
      } catch {
        // Keep showing the last look and try again.
      }
      clearTimeout(timer);
      if (current) timer = setTimeout(look, LOOK_EVERY);
    };
    void look();
    document.addEventListener('visibilitychange', look);
    return () => {
      current = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
      setRunning([]);
    };
  }, [bridge]);

  return running;
}

/** Such as "Playing for 1 h 12 min", or "Playing now" if it has just opened or Windows won't say when it did. */
export function runningLine({ since }: RunningGame, kind: GameKind, now: Date): string {
  const word = kind === 'app' ? 'Open' : 'Playing';
  const minutes = since === null ? NaN : Math.floor((now.getTime() - Date.parse(since)) / 60_000);
  return minutes >= 1 ? `${word} for ${duration(minutes)}` : `${word} now`;
}
