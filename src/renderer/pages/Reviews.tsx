import { useEffect, useRef } from 'react';
import type { LibraryGame, Review } from '../../shared/home';
import { cardId } from '../components/GameCard';
import { Cover } from '../components/Cover';
import { EmptyPage } from '../components/Mascot';
import { reviewDate } from '../components/YourReview';
import { inReviewOrder, ratingLine, REVIEW_ORDERS, type ReviewOrder } from '../lib/reviews';
import { PAGES } from './pages';

interface Props {
  /** Null until they are loaded. */
  reviews: Review[] | null;
  library: LibraryGame[];
  now: Date;
  order: ReviewOrder;
  setOrder: (order: ReviewOrder) => void;
  open: (game: LibraryGame, row?: string) => void;
  remove: (review: Review) => void;
  back: () => void;
}

/** Everything the owner has rated or reviewed, to look back on. */
export function Reviews({ reviews, library, now, order, setOrder, open, remove, back }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Coming back from a game, its cover here already has the keyboard.
    if (!title.current?.closest('main')?.contains(document.activeElement)) title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <main className="wide">
      <div className="page-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            {PAGES.reviews.title}
          </h1>
          <p>What you thought of your games. Only you can see these, and they stay on this PC.</p>
        </div>
        <button type="button" className="button" onClick={back}>
          Back to Library
        </button>
      </div>
      {reviews && reviews.length > 1 && (
        <div className="review-buttons" role="group" aria-label="Order">
          {(Object.keys(REVIEW_ORDERS) as ReviewOrder[]).map((id) => (
            <button key={id} type="button" className="chip" aria-pressed={order === id} onClick={() => setOrder(id)}>
              {REVIEW_ORDERS[id]}
            </button>
          ))}
        </div>
      )}
      {reviews?.length === 0 && (
        <EmptyPage>
          <p>No reviews yet. Open a game in your library, then give it a rating or write what you thought of it.</p>
        </EmptyPage>
      )}
      <ul className="reviews">
        {inReviewOrder(reviews ?? [], order).map((review) => {
          const game = library.find(({ id }) => review.games.includes(id));
          // Two reviews of one joined game each need their own.
          const row = `review-${review.id}-`;
          const name = game?.name ?? review.name;
          return (
            <li key={review.id}>
              {game ? (
                <button type="button" className="card-open" id={cardId(game.id, row)} aria-label={`About ${name}`} onClick={() => open(game, row)}>
                  <Cover src={game.cover} name={name} />
                </button>
              ) : (
                <Cover src={null} name={name} />
              )}
              <div>
                <h2 className="card-name">{name}</h2>
                {review.rating !== null && <p className="review-rating">{ratingLine(review.rating)}</p>}
                <p className="review-date">
                  {reviewDate(review, now)}
                  {!game && ' · Not in your library now'}
                </p>
                {review.words && <p className="review-words">{review.words}</p>}
                {!game && (
                  <button
                    type="button"
                    className="button"
                    aria-label={`Delete your review of ${name}`}
                    onClick={() => {
                      title.current?.focus({ preventScroll: true });
                      remove(review);
                    }}
                  >
                    Delete
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
