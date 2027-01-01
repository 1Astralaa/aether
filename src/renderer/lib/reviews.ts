import type { Review } from '../../shared/home';

/** The same as in src-tauri/core/src/reviews.rs. */
export const LONGEST_REVIEW = 5_000;

/** Every rating, the worst first. */
export const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const ratingLine = (rating: number) => `${rating} out of 10`;

/** The review a game shows. Joining two cards can leave it with two, and then it's the last one changed. */
export const reviewOf = (reviews: Review[], gameId: string): Review | undefined => reviews.find(({ games }) => games.includes(gameId));

/** The owner's rating of each game, by its id. */
export type GameRatings = ReadonlyMap<string, number>;

export function ratingsOf(reviews: Review[]): GameRatings {
  const shown = new Map<string, number | null>();
  for (const { games, rating } of reviews) for (const id of games) if (!shown.has(id)) shown.set(id, rating);
  return new Map([...shown].filter((one): one is [string, number] => one[1] !== null));
}

/** In the order they are listed. */
export const REVIEW_ORDERS = { newest: 'Newest first', best: 'Highest rated', worst: 'Lowest rated' };
export type ReviewOrder = keyof typeof REVIEW_ORDERS;

/** They come from the engine with the last one changed first. Ones without a rating go last when sorted by it. */
export function inReviewOrder(reviews: Review[], order: ReviewOrder): Review[] {
  if (order === 'newest') return reviews;
  return reviews.toSorted((a, b) => {
    if (a.rating === null || b.rating === null) return Number(a.rating === null) - Number(b.rating === null);
    return order === 'best' ? b.rating - a.rating : a.rating - b.rating;
  });
}

/** Reviews that were being written when their page was left, by the game's id. Kept until Aether closes, so that going back loses nothing. */
export const unfinished = new Map<string, string>();
