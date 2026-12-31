import type { LibraryGame, StoreId } from '../../shared/home';
import { copyName } from './own';

/** The least space between a menu and the edge of the window. */
const GAP = 8;

interface Size {
  width: number;
  height: number;
}

/** Where to put a menu's top left corner so that all of it can be seen. It opens down and to the right of the pointer, or up or to the left near an edge. */
export function placeMenu(at: { x: number; y: number }, menu: Size, page: Size): { left: number; top: number } {
  const place = (from: number, size: number, all: number) => Math.max(GAP, from + size + GAP <= all ? from : Math.min(from, all - GAP) - size);
  return { left: place(at.x, menu.width, page.width), top: place(at.y, menu.height, page.height) };
}

/** Which item the keyboard goes to next, or null if the key does nothing. After the last comes the first. A letter goes to the next item that starts with it. */
export function nextItem(key: string, now: number, labels: string[]): number | null {
  const count = labels.length;
  if (!count) return null;
  if (key === 'ArrowDown') return (now + 1) % count;
  if (key === 'ArrowUp') return (Math.max(now, 0) - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key.length !== 1 || key === ' ') return null;
  for (let step = 1; step <= count; step++) {
    const at = (now + step) % count;
    if (labels[at]!.toLowerCase().startsWith(key.toLowerCase())) return at;
  }
  return null;
}

export interface StartItem {
  label: string;
  /** Missing for whichever copy comes first. */
  from?: StoreId;
}

/** The ways to start a game: one, or one for each store it's installed from. */
export function startItems({ kind, installed, installedFrom }: LibraryGame): StartItem[] {
  if (!installed) return [{ label: 'Install' }];
  const word = kind === 'app' ? 'Open' : 'Play';
  return installedFrom.length > 1 ? installedFrom.map((from) => ({ label: `${word} from ${copyName(from)}`, from })) : [{ label: word }];
}
