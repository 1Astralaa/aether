import { expect, it } from 'vitest';
import { nextItem, placeMenu, startItems } from '../src/renderer/lib/menu';
import type { LibraryGame } from '../src/shared/home';

const game = (over: Partial<LibraryGame>): LibraryGame => ({
  id: 'a', name: 'A', kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: null, lastPlayed: null, ...over,
});

it('keeps the whole menu in the window', () => {
  const menu = { width: 200, height: 300 };
  const page = { width: 1000, height: 700 };
  expect(placeMenu({ x: 100, y: 100 }, menu, page)).toEqual({ left: 100, top: 100 });
  expect(placeMenu({ x: 950, y: 650 }, menu, page)).toEqual({ left: 750, top: 350 });
  // The Menu key can ask for it below a card that is partly out of view.
  expect(placeMenu({ x: 100, y: 900 }, menu, page)).toEqual({ left: 100, top: 392 });
  // Too short to hold it either way.
  expect(placeMenu({ x: 100, y: 200 }, menu, { width: 1000, height: 310 })).toEqual({ left: 100, top: 8 });
});

it('moves through the menu with the keyboard', () => {
  const labels = ['Play', 'About this game', 'Add to favourites', 'Hide this game'];
  expect(['ArrowDown', 'ArrowUp', 'Home', 'End', 'a', 'H', 'z', ' ', 'Enter'].map((key) => nextItem(key, 0, labels))).toEqual([1, 3, 0, 3, 1, 3, null, null, null]);
  expect(nextItem('ArrowDown', 3, labels)).toBe(0);
  expect(nextItem('a', 1, labels)).toBe(2);
  expect(nextItem('ArrowUp', -1, labels)).toBe(3);
  expect(nextItem('ArrowDown', -1, [])).toBeNull();
});

it('offers each store a game is installed from', () => {
  expect(startItems(game({}))).toEqual([{ label: 'Play' }]);
  expect(startItems(game({ kind: 'app' }))).toEqual([{ label: 'Open' }]);
  expect(startItems(game({ installed: false, installedFrom: [] }))).toEqual([{ label: 'Install' }]);
  expect(startItems(game({ installedFrom: ['steam', 'epic'] }))).toEqual([{ label: 'Play from Steam', from: 'steam' }, { label: 'Play from Epic', from: 'epic' }]);
});
