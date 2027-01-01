import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bestPrice, cheapestStores, notConnected, priceLine, severalLine, shopGames, shortened, soldOn, storeLines, viewedGames } from '../src/renderer/lib/store';
import { readTags, TAGS } from '../src/renderer/lib/tags';
import type { LibraryGame, StoreAccount, StoreGame } from '../src/shared/home';

const sale = (id: string, prices: StoreGame['prices']): StoreGame => ({ id, name: `Test game ${id}`, cover: null, ownedOn: [], prices });
const a = sale('A', [{ store: 'steam', pence: 900 }, { store: 'gog', pence: 700 }]);
const b = sale('B', [{ store: 'epic', pence: 500 }]);
const unpriced = sale('C', []);
const ids = (games: StoreGame[]) => games.map(({ id }) => id);

describe('choosing stores', () => {
  it('shows every priced game until a store is chosen', () => {
    expect(ids(shopGames([a, b, unpriced], [], ''))).toEqual(['A', 'B']);
  });
  it('shows games sold by any chosen store, and searches within them', () => {
    expect(ids(shopGames([a, b], ['steam'], ''))).toEqual(['A']);
    expect(ids(shopGames([a, b], ['steam', 'epic'], ''))).toEqual(['A', 'B']);
    expect(ids(shopGames([a, b], ['steam'], 'game b'))).toEqual([]);
    expect(ids(shopGames([a, b], ['xbox'], ''))).toEqual([]);
  });
  it('can leave out games that only one store sells', () => {
    expect(ids(shopGames([a, b], [], '', true))).toEqual(['A']);
    expect(ids(shopGames([a, b], ['gog'], '', true))).toEqual(['A']);
    expect(ids(shopGames([a, b], ['epic'], '', true))).toEqual([]);
  });
  it('can leave out games at or over a price, going by the chosen stores', () => {
    const free = sale('F', [{ store: 'epic', pence: 0 }]);
    const under = (pounds: number | null, chosen: StoreGame['ownedOn'] = []) => ids(shopGames([a, b, free, unpriced], chosen, '', false, [], pounds));
    expect(under(5)).toEqual(['F']);
    expect(under(8)).toEqual(['A', 'B', 'F']);
    expect(under(8, ['steam'])).toEqual([]);
    expect(under(null)).toEqual(['A', 'B', 'F']);
  });
  it('says when a game is on several stores, and which is cheapest', () => {
    expect(severalLine(a)).toMatch(/^On [234] stores$/);
    expect(severalLine(b)).toBe('');
    const at = (steam: number, gog: number): StoreGame => ({ ...a, prices: [{ store: 'gog', pence: gog }, { store: 'steam', pence: steam }] });
    expect(soldOn(at(1, 2))).toEqual(['steam', 'gog']);
    expect(cheapestStores(at(100, 200))).toEqual(['steam']);
    expect(cheapestStores(at(100, 100))).toEqual([]);
    expect([at(100, 200), at(100, 100), b].map(priceLine)).toEqual(['Cheapest on Steam', 'Same price on Steam and GOG', 'On Epic']);
  });
  it('shortens a long description between paragraphs', () => {
    expect(shortened('Short.')).toBe('Short.');
    const first = 'word '.repeat(60).trim();
    expect(shortened(`${first}\n\n${'more '.repeat(200)}`)).toBe(first);
    expect(shortened('word '.repeat(300))).toMatch(/word…$/);
  });
  it('gives the cheapest price at the chosen stores', () => {
    expect(bestPrice(a, [])).toEqual({ store: 'gog', pence: 700 });
    expect(bestPrice(a, ['steam', 'epic'])).toEqual({ store: 'steam', pence: 900 });
  });
});

describe('tags', () => {
  const run = { ...a, name: 'Deep Run', tags: ['singleplayer', 'fps', 'roguelike'] };
  const doom = { ...b, name: 'Doomed', tags: ['fps'] };
  const named = { ...b, id: 'D', name: 'Roguelike Kitchen', tags: ['simulation'] };
  const all = [run, doom, named, sale('E', a.prices)];
  const found = (query: string, tags: string[] = []) => shopGames(all, [], query, false, tags).map(({ name }) => name);

  it('shows games with every chosen tag', () => {
    expect(found('', ['fps'])).toEqual(['Deep Run', 'Doomed']);
    expect(found('', ['fps', 'roguelike'])).toEqual(['Deep Run']);
    expect(found('doom', ['fps'])).toEqual(['Doomed']);
    expect(found('', ['horror'])).toEqual([]);
  });
  it('finds games by typing a tag, as well as by name', () => {
    expect(found('Roguelike')).toEqual(['Deep Run', 'Roguelike Kitchen']);
    expect(found('single-player rogue-lite games')).toEqual(['Deep Run']);
    expect(found('doom fps')).toEqual(['Doomed']);
  });
  it('reads tags however they are written, taking the longest', () => {
    expect(readTags('First-Person Shooter & co-op')).toEqual({ tags: ['fps', 'co-op'], rest: '' });
    expect(readTags('third person shooter')).toEqual({ tags: ['third-person-shooter'], rest: '' });
    expect(readTags('Games Workshop')).toEqual({ tags: [], rest: 'games workshop' });
    expect(readTags('')).toEqual({ tags: [], rest: '' });
  });
  it('has the same tags in the same order as the engine', () => {
    const engine = readFileSync('src-tauri/core/src/shop/tags.rs', 'utf8');
    const ids = [...engine.slice(engine.indexOf('pub static TAGS'), engine.indexOf('/// The tag with this id')).matchAll(/\b(?:tag|genre)\("([^"]+)"/g)].map(([, id]) => id);
    expect(TAGS.map(({ id }) => id)).toEqual(ids);
  });
});

describe('store lines', () => {
  const owned = { kind: 'game', stores: ['steam'] } as LibraryGame;
  const app = { kind: 'app', stores: ['steam'] } as LibraryGame;
  it('counts the owner’s games, leaving out apps', () => {
    expect(storeLines('steam', [owned, app], null)).toEqual(['1 in your library']);
    expect(storeLines('gog', [owned], null)).toEqual(['No games found yet']);
  });
  it('only mentions sales once there are prices', () => {
    expect(storeLines('steam', [], [a, b])).toEqual(['1 loaded', 'No games found yet']);
  });
});

it('asks for an account only where there is one to connect', () => {
  const account = (store: StoreAccount['store'], state: StoreAccount['state']): StoreAccount => ({ store, state, checkedAt: null, problem: null });
  expect(notConnected([account('steam', 'ready'), account('gog', 'unavailable')])).toEqual(['steam']);
  expect(notConnected([account('steam', 'hidden')])).toEqual(['steam']);
  expect(notConnected([account('steam', 'connected'), account('epic', 'unavailable')])).toEqual([]);
});

it('has the last games the owner looked at, without any that are no longer for sale', () => {
  const games = ['a', 'b', 'c'].map((id) => ({ id, name: id, cover: null, prices: id === 'c' ? [] : [{ store: 'steam' as const, pence: 100 }], ownedOn: [] }));
  const store = { checkedAt: '2027-01-01T10:00:00Z', games, more: [] };
  expect(viewedGames({ ...store, viewed: ['b', 'gone', 'c', 'a'] }).map(({ id }) => id)).toEqual(['b', 'a']);
  expect([viewedGames(store), viewedGames(null)]).toEqual([[], []]);
});
