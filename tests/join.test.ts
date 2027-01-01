import { expect, it } from 'vitest';
import { alike, joinable, offered } from '../src/renderer/lib/join';
import type { LibraryGame, StoreId } from '../src/shared/home';

const game = (name: string, stores: StoreId[], kind: LibraryGame['kind'] = 'game'): LibraryGame => ({
  id: name, name, kind, cover: null, hero: null, stores, installed: true, installedFrom: stores, sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: null, lastPlayed: null,
});
const quest = game('The Quest 3: Wild', ['steam']);
const library = [quest, game('Quest 3 Wild - Game of the Year Edition', ['gog']), game('Quest of the Year', ['steam', 'epic']), game('The Year of the Cat', ['epic']), game('Wild Quest 3', ['gog'], 'app'), game('Wild', ['xbox'])];
const names = (games: LibraryGame[]) => games.map(({ name }) => name);

it('only joins the same kind of thing from different stores, and never a hidden one', () => {
  const none = { favourites: [], collections: [], hidden: [], pinned: [], next: [], top: [] };
  expect(names(joinable(quest, library, none))).toEqual(['Quest 3 Wild - Game of the Year Edition', 'The Year of the Cat', 'Wild']);
  expect(names(joinable(quest, library, { ...none, hidden: ['Wild'] }))).not.toContain('Wild');
});

it('offers similar names first, going by the words that matter', () => {
  expect(alike('The Year of the Cat', 'The Quest of the Year')).toBe(0);
  expect(alike('The Game', 'The Game')).toBe(0);
  const others = [library[3]!, library[1]!];
  expect(names(offered(quest, others, ''))).toEqual(['Quest 3 Wild - Game of the Year Edition']);
  expect(names(offered(quest, others, ' cat '))).toEqual(['The Year of the Cat']);
});
