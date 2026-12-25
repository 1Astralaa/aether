import { useEffect, useRef, type RefObject } from 'react';
import { glideFor, type Glide } from './glide';

/** Wheel movements closer together than this, in milliseconds, count as one go. */
const ONE_GO = 250;
/** How far the pointer moves before a press becomes a drag, so a slightly shaky click is still a click. */
const DRAG_FROM = 6;
/** A turn of a mouse wheel moves at least this far. Trackpads send much smaller steps. */
const WHEEL_TURN = 80;

/** Whether a row can still move that way. */
export function canMove(left: number, furthest: number, by: number): boolean {
  return by < 0 ? left > 1 : by > 0 && left < furthest - 1;
}

/** Where an arrow takes the row: most of a screen along, with a whole card at the left edge. */
export function nextStop(left: number, view: number, card: number, direction: 1 | -1): number {
  const cards = Math.max(1, Math.floor((view * 0.8) / card));
  const from = direction === 1 ? Math.floor(left / card + 0.01) : Math.ceil(left / card - 0.01);
  return Math.max(0, (from + direction * cards) * card);
}

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Lets a row move with the mouse wheel or by dragging it.
 * A turn of the wheel that started on the page keeps moving the page, even when a row passes under the pointer.
 * A row that is already at its end leaves the wheel to the page.
 * Gives back what moves the row, so its arrows and the wheel share one movement.
 */
export function useSideways(row: RefObject<HTMLElement | null>, ready: boolean): RefObject<Glide | null> {
  const shared = useRef<Glide | null>(null);
  useEffect(() => {
    const el = row.current;
    if (!el || !ready) return;
    const glide = glideFor(el);
    shared.current = glide;
    const furthest = () => el.scrollWidth - el.clientWidth;

    let last = -Infinity;
    let mine = false;
    // Runs before the row's own listener, and also sees wheel turns elsewhere on the page.
    const notice = (event: WheelEvent) => {
      const fresh = event.timeStamp - last > ONE_GO;
      last = event.timeStamp;
      if (!fresh) return;
      mine = event.target instanceof Node && el.contains(event.target) && canMove(el.scrollLeft, furthest(), event.deltaY);
    };
    const wheel = (event: WheelEvent) => {
      // Ctrl zooms. Sideways movement, from a trackpad or with Shift, already moves the row.
      if (!mine || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const turn = Math.abs(event.deltaY) >= WHEEL_TURN;
      glide.to(glide.target() + event.deltaY * (turn ? 2 : 1), calm());
    };

    let press: { x: number; left: number; id: number } | null = null;
    let dragged = false;
    const down = (event: PointerEvent) => {
      dragged = false;
      glide.stop();
      const onScrollbar = event.target === el && event.offsetY >= el.clientHeight;
      if (event.pointerType !== 'mouse' || event.button !== 0 || onScrollbar || furthest() < 1) return;
      press = { x: event.clientX, left: el.scrollLeft, id: event.pointerId };
    };
    const drag = (event: PointerEvent) => {
      if (!press) return;
      const moved = event.clientX - press.x;
      if (!dragged) {
        if (!(event.buttons & 1)) press = null;
        if (!press || Math.abs(moved) < DRAG_FROM) return;
        dragged = true;
        el.setPointerCapture(press.id);
        el.dataset.dragging = 'true';
      }
      el.scrollTo({ left: press.left - moved, behavior: 'instant' });
    };
    const up = () => {
      press = null;
      delete el.dataset.dragging;
      // The click that follows a drag comes straight after this.
      setTimeout(() => (dragged = false));
    };
    const click = (event: MouseEvent) => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const keepPicture = (event: DragEvent) => event.preventDefault();

    const stop = new AbortController();
    const { signal } = stop;
    window.addEventListener('wheel', notice, { capture: true, passive: true, signal });
    el.addEventListener('wheel', wheel, { passive: false, signal });
    el.addEventListener('pointerdown', down, { signal });
    el.addEventListener('pointermove', drag, { signal });
    el.addEventListener('pointerup', up, { signal });
    el.addEventListener('pointercancel', up, { signal });
    el.addEventListener('click', click, { capture: true, signal });
    el.addEventListener('dragstart', keepPicture, { signal });
    return () => {
      stop.abort();
      glide.stop();
      shared.current = null;
    };
  }, [row, ready]);

  return shared;
}
