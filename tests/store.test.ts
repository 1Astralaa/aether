import { describe, expect, it } from 'vitest';
import { bestPrice, cheapestStores, priceLine, severalLine, shopGames, shortened, soldOn, storeLines } from '../src/renderer/lib/store';
import type { LibraryGame, StoreGame } from '../src/shared/home';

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
