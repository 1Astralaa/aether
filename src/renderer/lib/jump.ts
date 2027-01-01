import { plain } from './library';
import { nextItem } from './menu';

type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'defaultPrevented' | 'target'>;

/** The letter or number that was pressed, or null if the key means something else or belongs to what is being typed in or chosen from. */
export function jumpKey({ key, ctrlKey, altKey, metaKey, defaultPrevented, target }: Press): string | null {
  if (defaultPrevented || ctrlKey || altKey || metaKey || !/^[\p{L}\p{N}]$/u.test(key)) return null;
  const field = target instanceof Element && target.closest('input, select, textarea, [role="menu"], [popover]');
  return field ? null : key;
}

/** The next game that starts with this letter after the one at `now`, going back to the first after the last. Null if there is none. */
export const jumpTo = (letter: string, names: string[], now: number): number | null => nextItem(plain(letter), now, names.map(plain));
