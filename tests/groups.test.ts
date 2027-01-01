import { describe, expect, it } from 'vitest';
import { byCollection, byMaker, byStore, type Group } from '../src/renderer/lib/groups';
import type { Collection, LibraryGame, StoreId } from '../src/shared/home';

const game = (id: string, ...stores: StoreId[]) => ({ id, name: id, stores }) as LibraryGame;
const made = (groups: Group[]) => groups.map(({ title, games }) => [title, games.map(({ id }) => id).join('')]);
const collection = (id: number, name: string, ...games: string[]): Collection => ({ id, name, games, rules: null });

describe('the Library’s headings', () => {
  it('puts a game under every store it’s from, in the usual order', () => {
    const games = [game('c', 'own'), game('b', 'gog', 'steam'), game('a', 'steam')];
    expect(made(byStore(games, []))).toEqual([['Steam', 'ba'], ['GOG', 'b'], ['Added by you', 'c']]);
    expect(made(byStore(games.slice(1), ['steam']))).toEqual([['Steam', 'ba']]);
  });
  it('puts a game under every collection it’s in, and the rest last', () => {
    const games = [game('a', 'steam'), game('b', 'steam'), game('c', 'steam')];
    const groups = byCollection(games, [collection(2, 'Later', 'b', 'gone'), collection(1, 'Empty'), collection(3, 'Short', 'b', 'a')]);
    expect(made(groups)).toEqual([['Later', 'b'], ['Short', 'ab'], ['Not in a collection', 'c']]);
    expect(groups.map(({ collection }) => collection?.id)).toEqual([2, 3, undefined]);
    expect(made(byCollection([], []))).toEqual([]);
  });
  it('lists makers from A to Z, with the ones that made one game together', () => {
    const games = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => game(id, 'steam'));
    const makers = { a: 'Zed', b: 'éclair', c: 'Zed', d: 'Alone', e: 'éclair', f: 'Single' };
    expect(made(byMaker(games, makers))).toEqual([['éclair', 'be'], ['Zed', 'ac'], ['Makers with one game', 'df'], ['Maker not known', 'g']]);
  });
  it('gives every heading its own id, even for a maker named like one', () => {
    const games = ['a', 'b', 'c'].map((id) => game(id, 'steam'));
    const ids = byMaker(games, { a: 'one-game', b: 'one-game', c: 'x' }).map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
