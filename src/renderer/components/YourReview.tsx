import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { LibraryGame, Review } from '../../shared/home';
import { count, dayLabel } from '../lib/game';
import { LONGEST_REVIEW, ratingLine, RATINGS, unfinished } from '../lib/reviews';

/** What to change. Anything left out stays as it is. */
export type ReviewEdit = Partial<Pick<Review, 'rating' | 'words'>>;

interface Props {
  game: LibraryGame;
  review?: Review;
  now: Date;
  /** False if it didn't work. */
  save: (change: ReviewEdit) => Promise<boolean>;
  remove: (review: Review) => void;
}

/** How many letters can be left before the box says so. */
const NEARLY_FULL = 500;

/** The owner's own rating and review of a game. */
export function YourReview({ game, review, now, save, remove }: Props) {
  /** Null while it isn't being written. */
  const [draft, setSavedDraft] = useState<string | null>(unfinished.get(game.id) ?? null);
  const setDraft = (words: string | null) => {
    if (words === null) unfinished.delete(game.id);
    else unfinished.set(game.id, words);
    setSavedDraft(words);
  };
  const [saving, setSaving] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const writing = draft !== null;
  const wasWriting = useRef(writing);
  // The box and the button take each other's place, so the keyboard has to follow. Not when the page opens with one unfinished.
  useEffect(() => {
    if (writing !== wasWriting.current) (writing ? box.current : button.current)?.focus({ preventScroll: true });
    wasWriting.current = writing;
  }, [writing]);

  const rating = review?.rating ?? null;
  const words = review?.words ?? '';
  const left = LONGEST_REVIEW - (draft?.length ?? 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (draft === null || saving) return;
    setSaving(true);
    const worked = draft.trim() === words || (await save({ words: draft }));
    setSaving(false);
    if (worked) setDraft(null);
  };

  return (
    <section className="game-section your-review" aria-labelledby="your-review">
      <h2 id="your-review">Your review</h2>
      <p>Only for you. It stays in Aether on this PC, and no store sees it.</p>
      <div className="ratings" role="group" aria-label="Your rating out of 10">
        {RATINGS.map((one) => (
          <button key={one} type="button" className="chip" aria-pressed={rating === one} aria-label={ratingLine(one)} title={rating === one ? 'Press again to take your rating away' : undefined} onClick={() => void save({ rating: rating === one ? null : one })}>
            {one}
          </button>
        ))}
        <span>{rating === null ? 'Not rated yet' : ratingLine(rating)}</span>
      </div>
      {draft === null ? (
        <>
          {words && <p className="review-words">{words}</p>}
          {review && <p className="review-date">{reviewDate(review, now)}</p>}
          <div className="review-buttons">
            <button ref={button} type="button" className="button" onClick={() => setDraft(words)}>
              {words ? 'Edit review' : 'Write a review'}
            </button>
            {review && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  // This button goes away, so keep the keyboard's place.
                  button.current?.focus({ preventScroll: true });
                  remove(review);
                }}
              >
                {words ? 'Delete review' : 'Delete rating'}
              </button>
            )}
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <textarea ref={box} rows={7} maxLength={LONGEST_REVIEW} value={draft} aria-label={`Your review of ${game.name}`} placeholder="What did you think of it?" onChange={(event) => setDraft(event.target.value)} />
          {left <= NEARLY_FULL && <p className="review-date">{left === 1 ? '1 letter' : `${count(left)} letters`} left</p>}
          <div className="review-buttons">
            <button type="submit" className="button button-main" aria-disabled={saving}>
              Save
            </button>
            <button type="button" className="button" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

/** When it was written, and when it was changed if that was on another day. */
export function reviewDate({ written, changed }: Review, now: Date): string {
  const [first, last] = [dayLabel(written, now), dayLabel(changed, now)];
  return first === last ? first : `${first}, changed ${last.replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}`;
}
