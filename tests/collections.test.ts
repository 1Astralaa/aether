import { expect, it } from 'vitest';
import { notHidden, onShelf, shelfToShow } from '../src/renderer/lib/collections';
import type { LibraryGame, Shelves } from '../src/shared/home';

const game = (id: string, kind: LibraryGame['kind'] = 'game'): LibraryGame => ({
  id, name: id, kind, cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: null, lastPlayed: null,
});
const library = [game('a'), game('b'), game('tool', 'app')];
const shelves: Shelves = { favourites: ['tool', 'b'], collections: [{ id: 4, name: 'Later', games: ['a', 'gone'], rules: null }], hidden: [], pinned: [], next: [], top: [] };
const ids = (games: LibraryGame[]) => games.map(({ id }) => id);

it('shows what is on each shelf', () => {
  expect(ids(onShelf(library, 'all', shelves))).toEqual(['a', 'b']);
  expect(ids(onShelf(library, 'apps', shelves))).toEqual(['tool']);
  expect(ids(onShelf(library, 'favourites', shelves))).toEqual(['b', 'tool']);
  expect(ids(onShelf(library, 4, shelves))).toEqual(['a']);
  expect(onShelf(library, 9, shelves)).toEqual([]);
});

it('goes back to every game when a shelf is gone', () => {
  expect([shelfToShow(4, false, shelves), shelfToShow(9, true, shelves), shelfToShow('apps', false, shelves), shelfToShow('apps', true, shelves), shelfToShow('favourites', false, shelves)]).toEqual([4, 'all', 'all', 'apps', 'favourites']);
});

it('keeps hidden games on their own shelf', () => {
  const tidied: Shelves = { ...shelves, hidden: ['a', 'tool', 'gone'] };
  expect(ids(onShelf(library, 'hidden', tidied))).toEqual(['a', 'tool']);
  expect((['all', 'apps', 'favourites', 4] as const).map((shelf) => ids(onShelf(library, shelf, tidied)))).toEqual([['b'], [], ['b'], []]);
  expect(ids(notHidden(library, tidied))).toEqual(['b']);
  expect([shelfToShow('hidden', false, tidied), shelfToShow('hidden', false, shelves)]).toEqual(['hidden', 'all']);
});
