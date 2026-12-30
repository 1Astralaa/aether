import { useCallback, useLayoutEffect, useRef } from 'react';

/** One function that never changes but always does the newest thing, so that cards given it aren't drawn again for nothing. Only for things the owner does, not for use while drawing. */
export function useSteady<Args extends unknown[], Answer>(act: (...args: Args) => Answer): (...args: Args) => Answer {
  const latest = useRef(act);
  useLayoutEffect(() => {
    latest.current = act;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}

/** The new list, but with the old copy of each thing that is still the same. The engine sends everything again each time. */
export function keepSame<T extends { id: string }>(before: T[], after: T[]): T[] {
  const old = new Map(before.map((one) => [one.id, one]));
  return after.map((one) => {
    const known = old.get(one.id);
    return known && JSON.stringify(known) === JSON.stringify(one) ? known : one;
  });
}
