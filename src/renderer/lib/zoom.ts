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
    // Stops the page scrolling while the wheel zooms. A listener that can stop a scroll makes every turn of the wheel wait for
    // the page's code before anything moves, so this one is only there while Ctrl is held.
    const stop = (event: WheelEvent) => event.ctrlKey && event.preventDefault();
    const hold = (held: boolean) => (held ? window.addEventListener('wheel', stop, { passive: false }) : window.removeEventListener('wheel', stop));
    const onKey = (event: KeyboardEvent) => {
      hold(event.ctrlKey);
      const wanted = zoomKey(event);
      if (!wanted) return;
      event.preventDefault();
      latest.current(wanted);
    };
    const onKeyUp = (event: KeyboardEvent) => hold(event.ctrlKey);
    const onBlur = () => hold(false);
    const onWheel = (event: WheelEvent) => {
      // Also covers Ctrl having been pressed before Aether was in front.
      hold(event.ctrlKey);
      if (!event.ctrlKey) return;
      // Turning back starts again, so the first notch always counts.
      if (Math.sign(event.deltaY) !== Math.sign(turned)) turned = 0;
      turned += event.deltaY;
      if (Math.abs(turned) < WHEEL_STEP) return;
      latest.current(turned < 0 ? 1 : -1);
      turned = 0;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      hold(false);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('wheel', onWheel);
    };
  }, []);
}
