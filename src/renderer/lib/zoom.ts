import { useEffect, useRef } from 'react';

export type ZoomChange = 1 | -1 | 'reset';

const KEYS: Record<string, ZoomChange> = { '+': 1, '=': 1, '-': -1, _: -1, '0': 'reset' };

/** About one notch of a mouse wheel. Touchpads send many smaller amounts that add up to it. */
const WHEEL_STEP = 100;

/** What a key press asks for, or null if it isn't about zoom. */
export function zoomKey({ key, ctrlKey, altKey, metaKey }: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>): ZoomChange | null {
  return ctrlKey && !altKey && !metaKey ? (KEYS[key] ?? null) : null;
}

/** Listens for Ctrl with +, -, 0 or the mouse wheel. */
export function useZoomControls(change: (change: ZoomChange) => void): void {
  const latest = useRef(change);
  useEffect(() => {
    latest.current = change;
  });

  useEffect(() => {
    let turned = 0;
    const onKey = (event: KeyboardEvent) => {
      const wanted = zoomKey(event);
      if (!wanted) return;
      event.preventDefault();
      latest.current(wanted);
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      // Turning back starts again, so the first notch always counts.
      if (Math.sign(event.deltaY) !== Math.sign(turned)) turned = 0;
      turned += event.deltaY;
      if (Math.abs(turned) < WHEEL_STEP) return;
      latest.current(turned < 0 ? 1 : -1);
      turned = 0;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, []);
}
