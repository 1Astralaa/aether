import { useEffect, type RefObject } from 'react';

/** How long after the last movement, in milliseconds, the page counts as still. */
const STILL_AFTER = 120;

/** Marks a page while it moves, so that nothing pops up as it passes under a still pointer. It never draws the page again. */
export function useScrolling(page: RefObject<HTMLElement | null>, ready: boolean): void {
  useEffect(() => {
    const el = page.current;
    if (!el || !ready) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const moved = () => {
      if (timer === undefined) el.dataset.scrolling = 'true';
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        delete el.dataset.scrolling;
      }, STILL_AFTER);
    };
    el.addEventListener('scroll', moved, { passive: true });
    return () => {
      el.removeEventListener('scroll', moved);
      clearTimeout(timer);
      delete el.dataset.scrolling;
    };
  }, [page, ready]);
}
