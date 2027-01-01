import { useEffect, useRef, useState, type PointerEvent as Press } from 'react';

/** Where a game can be dropped: Favourites, or the id of a collection. */
export type DropId = 'favourites' | number;

/** How far the mouse moves before it's a drag, so that a shaky click still opens the game. */
const FAR_ENOUGH = 8;

export const isDrag = (from: { x: number; y: number }, to: { x: number; y: number }) => Math.hypot(to.x - from.x, to.y - from.y) >= FAR_ENOUGH;

/** What is under the mouse, from its `data-drop`. */
export function readDrop(value: string | undefined): DropId | null {
  if (value === 'favourites') return value;
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

const dropAt = (x: number, y: number) => readDrop(document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]')?.dataset.drop);

/**
 * Dragging a game's cover onto a collection. It follows the mouse itself, because the window uses Windows' own dragging for files
 * from other programs, which stops a page from using it. The keyboard has the game's menu and page instead.
 */
export function useDragging(drop: (gameId: string, onto: DropId) => void) {
  /** The game being dragged, and what it's over. */
  const [dragging, setDragging] = useState<{ id: string; over: DropId | null } | null>(null);
  /** The cover that follows the mouse. Moved without drawing the page again. */
  const ghost = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef(drop);
  useEffect(() => {
    latest.current = drop;
  });
  useEffect(() => () => stop.current?.(), []);

  const place = () => {
    if (ghost.current) ghost.current.style.transform = `translate(${at.current.x + 12}px, ${at.current.y + 12}px)`;
  };

  /** For when the mouse goes down on a cover. */
  const press = (id: string, event: Press) => {
    if (event.button !== 0 || event.pointerType === 'touch' || stop.current) return;
    const from = { x: event.clientX, y: event.clientY };
    let moving = false;

    const onMove = (event: PointerEvent) => {
      at.current = { x: event.clientX, y: event.clientY };
      if (!moving && !isDrag(from, at.current)) return;
      moving = true;
      place();
      const over = dropAt(event.clientX, event.clientY);
      setDragging((before) => (before?.id === id && before.over === over ? before : { id, over }));
    };
    const onUp = (event: PointerEvent) => {
      const over = moving ? dropAt(event.clientX, event.clientY) : null;
      end();
      if (over !== null) latest.current(id, over);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !moving) return;
      // So that it doesn't also go back a page.
      event.preventDefault();
      event.stopPropagation();
      end();
    };
    /** Letting go over a cover counts as a click, which would open that game. */
    const noClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const end = () => {
      stop.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
      window.removeEventListener('keydown', onKey, true);
      if (moving) {
        setDragging(null);
        // After Esc the button is still down, so wait for it.
        window.addEventListener('click', noClick, true);
        const allow = () => setTimeout(() => window.removeEventListener('click', noClick, true));
        if (released) allow();
        else window.addEventListener('pointerup', allow, { once: true });
      }
    };
    let released = false;
    window.addEventListener('pointerup', () => (released = true), { once: true, capture: true });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
    window.addEventListener('keydown', onKey, true);
    stop.current = end;
  };

  return { dragging, ghost, place, press };
}
