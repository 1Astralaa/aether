import { expect, it } from 'vitest';
import { freeUntil, inOrder, isReached, readPrice, sinceAdded, typedPrice } from '../src/renderer/lib/wishlist';
import type { Wish } from '../src/shared/home';

const wish = (id: number, over: Partial<Wish> = {}): Wish => ({ id, name: `Game ${id}`, game: `game-${id}`, cover: null, prices: [{ store: 'steam', pence: 1000, was: null }], ownedOn: [], alert: { kind: 'drop' }, addedPence: 1000, isNew: false, ...over });

it('reads a price however it is typed', () => {
  expect(['10', '£9.99', ' £ 9,5 ', '0', '999.99'].map(readPrice)).toEqual([1000, 999, 950, 0, 99_999]);
  for (const bad of ['', 'ten', '-5', '1000', '9.999', '1e2', '5 pounds']) expect(readPrice(bad)).toBeNull();
  expect([999, 1000, 950].map(typedPrice)).toEqual(['9.99', '10', '9.50']);
});

it('knows when a game is at the owner’s price', () => {
  expect(isReached(wish(1, { alert: { kind: 'price', pence: 1000 } }))).toBe(true);
  expect(isReached(wish(1, { alert: { kind: 'price', pence: 999 } }))).toBe(false);
  expect(isReached(wish(1, { alert: { kind: 'price', pence: 5000 }, prices: [] }))).toBe(false);
  expect(isReached(wish(1, { alert: { kind: 'price', pence: 5000 }, ownedOn: ['steam'] }))).toBe(false);
});

it('says how much less a game costs than when it was added', () => {
  expect(sinceAdded(wish(1, { addedPence: 1350 }))).toBe('£3.50 less than when you added it');
  expect(sinceAdded(wish(1, { addedPence: 900 }))).toBe('');
  expect(sinceAdded(wish(1, { addedPence: null }))).toBe('');
});

it('puts what is worth looking at first', () => {
  const games = [wish(1), wish(2, { ownedOn: ['gog'] }), wish(3, { addedPence: 2000 }), wish(4), wish(5, { alert: { kind: 'price', pence: 1000 } })];
  expect(inOrder(games, [4]).map(({ id }) => id)).toEqual([5, 4, 3, 1, 2]);
});

it('says how long a free game can be had for', () => {
  const now = new Date(2026, 11, 30, 18);
  const at = (day: number, hour: number) => freeUntil(new Date(2026, 11, day, hour).toISOString(), now);
  expect(at(30, 23)).toBe('Get it by today at 23:00 and it’s yours to keep');
  expect(at(31, 16)).toBe('Get it by tomorrow at 16:00 and it’s yours to keep');
  expect(at(38, 16)).toBe('Get it by Thursday 7 January at 16:00 and it’s yours to keep');
});
