import type { OverlayState } from '../../shared/home';
import { PAGES } from '../pages/pages';
import { MENU } from './moving';

/** One thing that keys or the mouse can do. */
export interface ShortcutRow {
  does: string;
  /** Each way to do it, as the keys to hold and press together. None while it's turned off. */
  ways: string[][];
  note?: string;
  /** Whether the owner can choose its keys, on the page for the overlay. */
  canChange?: boolean;
}

export interface ShortcutGroup {
  name: string;
  rows: ShortcutRow[];
}

const inGame = ({ show, shortcut, taken }: OverlayState): ShortcutRow => ({
  does: 'Open or close the overlay',
  ways: show ? [shortcut.split('+')] : [],
  note: !show ? 'The overlay is turned off.' : taken ? 'Another program is using these keys, so they don’t work in Aether.' : undefined,
  canChange: true,
});

/** Everything for the Shortcuts page, in two columns. A new shortcut anywhere in Aether needs a line here. */
export function shortcutColumns(overlay: OverlayState | undefined): ShortcutGroup[][] {
  return [
    [
      { name: 'Pages', rows: [...MENU.map((page, at) => ({ does: PAGES[page].title, ways: [['Ctrl', String(at + 1)]] })), ...(overlay ? [{ does: 'Open Home, Library or Store from outside Aether', ways: [['Right-click']], note: 'On Aether’s icon on the taskbar, or the one by the clock.' }] : [])] },
      {
        name: 'Going back',
        rows: [
          { does: 'Go back one step', ways: [['Esc'], ['Mouse back button']] },
          { does: 'Close what’s open', ways: [['Esc']], note: 'Such as a menu, Customise or a game in the Store.' },
        ],
      },
      ...(overlay ? [{ name: 'In a game', rows: [inGame(overlay)] }] : []),
    ],
    [
      {
        name: 'Zoom',
        rows: [
          { does: 'Zoom in', ways: [['Ctrl', '+'], ['Ctrl', 'Wheel up']] },
          { does: 'Zoom out', ways: [['Ctrl', '−'], ['Ctrl', 'Wheel down']] },
          { does: 'Back to 100%', ways: [['Ctrl', '0']] },
        ],
      },
      {
        name: 'Games',
        rows: [
          { does: 'Open a game’s menu in the Library', ways: [['Right-click'], ['Shift', 'F10']] },
          { does: 'Move through that menu', ways: [['↑'], ['↓']] },
          { does: 'See a game’s time, size and achievements', ways: [['Rest on its cover']], note: 'With the mouse, or with Tab. You can turn it off in the Library, under More and then Customise.' },
          { does: 'Add a game to a collection in the Library', ways: [['Drag its cover']] },
          { does: 'Jump to a letter in the Library', ways: [['A'], ['Z']], note: 'Any letter or number, while your games are sorted by name. Press it again for the next one.' },
          { does: 'Move a row of games sideways', ways: [['Mouse wheel'], ['Drag']] },
        ],
      },
      {
        name: 'Moving around',
        rows: [
          { does: 'Previous or next page', ways: [['←'], ['→']], note: 'In Settings, a recap, or when Nimbus shows what’s new.' },
          { does: 'Next button', ways: [['Tab']] },
          { does: 'Previous button', ways: [['Shift', 'Tab']] },
          { does: 'Press a button', ways: [['Enter'], ['Space']] },
        ],
      },
    ],
  ];
}
