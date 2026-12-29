import { useEffect, useState } from 'react';

/** Long enough to see what it is. Any quicker and the loading screen would only flash. */
export const SHORTEST = 900;
/** After this Aether opens anyway, so that a store that never answers can't keep the owner out of Settings or an update. */
export const LONGEST = 15_000;

/** What Aether needs before it can show a page. The settings come first, because they hold the theme. */
export interface Loaded {
  library: boolean;
  store: boolean;
}

/** How much is ready, out of 100. */
export function loadedShare({ library, store }: Loaded): number {
  return Math.round(((1 + Number(library) + Number(store)) / 3) * 100);
}

/** Whether to leave the loading screen, `waited` milliseconds after it appeared. */
export function canOpen({ library, store }: Loaded, waited: number): boolean {
  return waited >= LONGEST || (library && store && waited >= SHORTEST);
}

/** Whether the loading screen is showing. */
export function useLoading(started: boolean, loaded: Loaded): boolean {
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    if (!started) return;
    // Timers still run while another window covers Aether, but animations don't, so nothing here waits for one.
    const timers = [SHORTEST, LONGEST].map((time) => setTimeout(() => setWaited(time), time));
    return () => timers.forEach(clearTimeout);
  }, [started]);
  return !canOpen(loaded, waited);
}
