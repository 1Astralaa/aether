import { useEffect, useRef } from 'react';
import type { PageId } from '../pages/pages';

/** The pages in the menu, in order. Ctrl with 1 to 5 opens them. */
export const MENU = ['home', 'library', 'store', 'wishlist', 'news'] as const satisfies PageId[];

export type MenuPage = (typeof MENU)[number];

export const isInMenu = (page: PageId): page is MenuPage => MENU.some((id) => id === page);

/** The button in the top bar that opens a page. */
export const navId = (page: PageId) => `nav-${page}`;

/** The mouse's own button for going back, usually on its side. */
const BACK_BUTTON = 3;

type Press = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>;

/** The page a key press asks for, or null. It goes by where the key is, because some keyboards need Shift for numbers. */
export function pageKey({ code, ctrlKey, altKey, metaKey, shiftKey }: Press): MenuPage | null {
  // AltGr counts as Ctrl and Alt together, and types things.
  if (!ctrlKey || altKey || metaKey || shiftKey) return null;
  const number = /^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1];
  return (number && MENU[Number(number) - 1]) || null;
}

/** Whether Esc belongs to what is being typed in or chosen from. An empty search has nothing to clear, so it doesn't. */
export function keepsEscape(field: { type: string; value: string } | null): boolean {
  return field !== null && !(field.type === 'search' && !field.value);
}

/** Closes the choices that are open above a page, such as Customise, with the button that opened them. False if there are none. */
export function closePanel(within: HTMLElement | null): boolean {
  const panel = within?.querySelector('.customise:not([hidden]), .join-game');
  const opener = panel && within?.querySelector<HTMLElement>(`[aria-expanded="true"][aria-controls="${panel.id}"]`);
  if (!opener) return false;
  opener.click();
  opener.focus({ preventScroll: true });
  return true;
}

interface Moves {
  /** Opens a page in the menu. */
  openPage: (page: MenuPage) => void;
  /** Goes back one step. `mouse` is false for Esc, which panels in front of the page look after themselves. */
  back: (mouse: boolean) => void;
}

/** Listens for Ctrl with 1 to 5, Esc and the mouse's back button. */
export function useMoving(moves: Moves): void {
  const latest = useRef(moves);
  useEffect(() => {
    latest.current = moves;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Holding a key down shouldn't leave one page after another.
      if (event.defaultPrevented || event.repeat) return;
      const page = pageKey(event);
      if (page) {
        event.preventDefault();
        return latest.current.openPage(page);
      }
      if (event.key !== 'Escape' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const field = event.target instanceof Element ? event.target.closest<HTMLInputElement>('input, select, textarea') : null;
      if (!keepsEscape(field)) latest.current.back(false);
    };
    const onMouse = (event: MouseEvent) => {
      if (event.button !== BACK_BUTTON) return;
      event.preventDefault();
      latest.current.back(true);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  }, []);
}
