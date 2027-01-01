import { expect, it } from 'vitest';
import { onShelf } from '../src/renderer/lib/collections';
import { byRules, NO_RULES, withSmart } from '../src/renderer/lib/smart';
import type { CollectionRules, LibraryGame, Shelves } from '../src/shared/home';

const now = new Date('2026-12-31T12:00:00Z');
const game = (id: string, more: Partial<LibraryGame> = {}): LibraryGame => ({
  id, name: id, kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: null, lastPlayed: null, ...more,
});
const library = [
  game('new'),
  game('away', { installed: false }),
  game('old', { stores: ['epic'], minutesPlayed: 600, lastPlayed: '2026-01-01T00:00:00Z' }),
  game('unknown', { stores: ['gog'], minutesPlayed: null }),
  game('tool', { kind: 'app' }),
];
const tags = { new: ['co-op', 'rpg'], away: ['co-op'], tool: ['co-op'] };
const fits = (rules: Partial<CollectionRules>) => byRules(library, { ...NO_RULES, ...rules }, tags, now).map(({ id }) => id);

it('needs a game to fit every rule', () => {
  expect(fits({ installed: true })).toEqual(['new', 'old', 'unknown']);
  expect(fits({ installed: false })).toEqual(['away']);
  expect(fits({ played: 'never' })).toEqual(['new', 'away']);
  expect(fits({ played: 'ago' })).toEqual(['old']);
  expect(fits({ stores: ['epic', 'gog'] })).toEqual(['old', 'unknown']);
  expect(fits({ tags: ['co-op'] })).toEqual(['new', 'away']);
  expect(fits({ tags: ['co-op', 'rpg'] })).toEqual(['new']);
  expect(fits({ tags: ['co-op'], installed: false, played: 'never', stores: ['steam'] })).toEqual(['away']);
  expect(fits({ tags: ['co-op'], stores: ['epic'] })).toEqual([]);
});

it('has nothing in it until a rule is chosen', () => {
  expect(fits({})).toEqual([]);
});

it('fills smart collections and leaves the rest alone', () => {
  const chosen = { id: 1, name: 'Later', games: ['old'], rules: null };
  const plain: Shelves = { favourites: ['new'], collections: [chosen], hidden: [], pinned: [], next: [], top: [] };
  expect(withSmart(plain, library, tags, now)).toBe(plain);

  const smart = { id: 2, name: 'Co-op', games: [], rules: { ...NO_RULES, tags: ['co-op'] } };
  const filled = withSmart({ ...plain, collections: [chosen, smart], hidden: ['new'] }, library, tags, now);
  expect(filled.collections.map(({ games }) => games)).toEqual([['old'], ['new', 'away']]);
  expect(onShelf(library, 2, filled).map(({ id }) => id)).toEqual(['away']);
});

it('lets games in and out as they change', () => {
  const rules = { ...NO_RULES, played: 'never' as const };
  const played = library.map((one) => (one.id === 'new' ? { ...one, minutesPlayed: 5, lastPlayed: now.toISOString() } : one));
  expect(byRules(played, rules, tags, now).map(({ id }) => id)).toEqual(['away']);
});
