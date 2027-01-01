import { expect, it } from 'vitest';
import { commonTags, fitting, inOrder, likenesses, NO_FILTERS, reasonFor, shownOn, stillThere, type SuggestFilters } from '../src/renderer/lib/suggest';
import type { LibraryGame, Shelves } from '../src/shared/home';

const now = new Date('2026-12-30T18:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

const game = (id: string, over: Partial<LibraryGame> = {}): LibraryGame => ({
  id, name: id.toUpperCase(), kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: null, lastPlayed: null, ...over,
});
const library = [
  game('new'),
  game('tried', { minutesPlayed: 119, lastPlayed: daysAgo(20), owners: ['me'] }),
  game('loved', { minutesPlayed: 6000, lastPlayed: daysAgo(200), installed: false }),
  game('silent', { minutesPlayed: null, stores: ['epic'] }),
  game('tool', { kind: 'app' }),
];
const tags = { new: ['co-op', 'rpg'], tried: ['co-op', 'fps'], loved: ['co-op', 'rpg'], tool: ['co-op'] };
const shelves: Shelves = { favourites: ['tool', 'new'], collections: [{ id: 4, name: 'Later', games: ['loved'], rules: null }], hidden: [], pinned: [], next: [], top: [] };
const ids = (games: LibraryGame[]) => games.map(({ id }) => id);
const fits = (filters: Partial<SuggestFilters>) => ids(fitting(library, { ...NO_FILTERS, ...filters }, tags, shelves, now));

it('keeps only games that fit every filter, and never apps', () => {
  expect(fits({})).toEqual(['new', 'tried', 'loved', 'silent']);
  expect(fits({ installed: true })).toEqual(['new', 'tried', 'silent']);
  expect(fits({ shelf: 'favourites' })).toEqual(['new']);
  expect(fits({ shelf: 4 })).toEqual(['loved']);
  expect(fits({ stores: ['epic', 'gog'] })).toEqual(['silent']);
  expect(fits({ owners: ['me'] })).toEqual(['tried']);
  expect(fits({ tags: ['co-op', 'rpg'] })).toEqual(['new', 'loved']);
  expect(fits({ tags: ['co-op', 'rpg'], installed: true })).toEqual(['new']);
});

it('never guesses how much a game with no record was played', () => {
  expect([fits({ played: 'never' }), fits({ played: 'little' }), fits({ played: 'ago' })]).toEqual([['new'], ['tried'], ['loved']]);
});

it('doesn’t say a game was hardly played when only Aether timed it', () => {
  const timed = game('timed', { minutesPlayed: 30, minutesTimed: 30, timedStores: ['epic'], stores: ['epic'] });
  expect(fitting([timed], { ...NO_FILTERS, played: 'little' }, {}, shelves, now)).toEqual([]);
});

it('turns off filters for a collection or an account that has gone', () => {
  const filters: SuggestFilters = { ...NO_FILTERS, shelf: 9, owners: ['me', 'gone'] };
  expect(stillThere(filters, shelves, ['me'])).toEqual({ ...NO_FILTERS, owners: ['me'] });
  expect(stillThere({ ...filters, shelf: 4 }, shelves, []).shelf).toBe(4);
});

it('lists tags by how many games have them', () => {
  expect(commonTags(library, tags)).toEqual(['co-op', 'rpg', 'fps']);
});

it('finds the played game that each is most like', () => {
  const like = likenesses(library, tags);
  // Every tagged game is co-op, so that says nothing. A game under 2 hours isn't something to go by.
  expect(like.get('new')).toMatchObject({ game: { id: 'loved' }, shared: ['rpg'] });
  expect(like.get('new')!.score).toBeCloseTo(1);
  expect([like.has('tried'), like.has('loved'), like.has('silent'), like.has('tool')]).toEqual([false, false, false, false]);
  expect(likenesses([], {}).size).toBe(0);
  expect(likenesses([library[2]!], tags).size).toBe(0);
});

it('usually puts games like the ones played most first, and keeps that order while the page is open', () => {
  const like = likenesses(library, tags);
  const twins = [game('other'), game('new')];
  const firsts = Array.from({ length: 200 }, (_, seed) => inOrder(twins, like, now, seed)[0]!.id);
  const share = firsts.filter((id) => id === 'new').length / firsts.length;
  expect(share).toBeGreaterThan(0.75);
  expect(share).toBeLessThan(1);
  const same = Array.from({ length: 12 }, (_, i) => game(`g${i}`));
  const order = (seed: number) => ids(inOrder(same, new Map(), now, seed));
  expect(order(5)).toEqual(order(5));
  expect(new Set(Array.from({ length: 50 }, (_, seed) => order(seed)[0])).size).toBeGreaterThan(6);
});

it('gives a different first game each time, and gets round to them all', () => {
  for (const many of [2, 3, 6, 7, 12, 13, 40]) {
    const games = Array.from({ length: many }, (_, i) => game(`g${i}`));
    const turns = Array.from({ length: many }, (_, turn) => ids(shownOn(games, turn)));
    expect(new Set(turns.flat()).size).toBe(many);
    turns.forEach((shown, turn) => {
      expect(new Set(shown).size).toBe(Math.min(6, many));
      if (turn) expect(shown[0]).not.toBe(turns[turn - 1]![0]);
    });
  }
  expect([shownOn([], 3), ids(shownOn([game('a')], 3))]).toEqual([[], ['a']]);
});

it('only gives reasons it knows', () => {
  const like = likenesses(library, tags);
  const [fresh, tried, loved, silent] = library as [LibraryGame, LibraryGame, LibraryGame, LibraryGame];
  expect(reasonFor(fresh, like.get('new'), true, now)).toBe('You’ve played LOVED for 100 h, and both are tagged RPG.');
  expect(reasonFor(fresh, undefined, true, now)).toBe('It’s one of your favourites.');
  expect(reasonFor(fresh, undefined, false, now)).toBe('You have it, but you haven’t played it yet.');
  expect(reasonFor(loved, undefined, false, now)).toBe('You haven’t played it for over 3 months.');
  for (const one of [tried, silent]) expect(reasonFor(one, undefined, false, now)).toBe('Picked by chance from the games that fit.');
});

it('never suggests a hidden game', () => {
  const all = fitting(library, NO_FILTERS, tags, shelves, now);
  expect(fitting(library, NO_FILTERS, tags, { ...shelves, hidden: [all[0]!.id] }, now)).toEqual(all.slice(1));
});
