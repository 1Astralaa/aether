import { describe, expect, it } from 'vitest';
import { reviewDate } from '../src/renderer/components/YourReview';
import { sortGames } from '../src/renderer/lib/library';
import { inReviewOrder, ratingsOf, reviewOf } from '../src/renderer/lib/reviews';
import type { LibraryGame, Review } from '../src/shared/home';

const review = (id: number, games: string[], rating: number | null, over: Partial<Review> = {}): Review => ({
  id, games, name: `Game ${id}`, rating, words: '', written: '2027-01-01T12:00:00Z', changed: '2027-01-01T12:00:00Z', ...over,
});
const game = (id: string): LibraryGame => ({
  id, name: id, kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesTwoWeeks: null, minutesPlayed: 0, minutesThisWeek: null, lastPlayed: null,
});
const ids = (all: { id: number | string }[]) => all.map(({ id }) => id);

describe('reviews', () => {
  const all = [review(1, ['a'], 7), review(2, ['b'], null), review(3, [], 10), review(4, ['a'], 9), review(5, ['c', 'd'], 2)];

  it('shows the one changed last when a game has two', () => {
    expect(reviewOf(all, 'a')?.id).toBe(1);
    expect(reviewOf(all, 'd')?.id).toBe(5);
    expect(reviewOf(all, 'nothing')).toBeUndefined();
    expect([...ratingsOf(all)]).toEqual([['a', 7], ['c', 2], ['d', 2]]);
    expect(ratingsOf([review(1, ['a'], null), review(2, ['a'], 9)]).has('a')).toBe(false);
  });
  it('goes by rating, with ones that have none last', () => {
    expect(ids(inReviewOrder(all, 'newest'))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(inReviewOrder(all, 'best'))).toEqual([3, 4, 1, 5, 2]);
    expect(ids(inReviewOrder(all, 'worst'))).toEqual([5, 1, 4, 3, 2]);
  });
  it('sorts the Library by rating, then by name', () => {
    const games = ['z', 'c', 'b', 'a'].map(game);
    expect(ids(sortGames(games, 'rated', undefined, ratingsOf(all)))).toEqual(['a', 'c', 'b', 'z']);
  });
  it('only says it was changed if that was on another day', () => {
    const now = new Date('2027-01-03T12:00:00Z');
    expect(reviewDate(all[0]!, now)).not.toContain('changed');
    expect(reviewDate(review(1, [], 1, { changed: '2027-01-02T12:00:00Z' }), now)).toMatch(/, changed yesterday$/);
  });
});
