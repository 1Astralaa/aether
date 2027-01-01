import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { calm, nextStop, useSideways } from '../lib/sideways';

interface Props {
  title: string;
  note?: string;
  link?: { label: string; go: () => void };
  /** Shown instead of the row when there are no cards. */
  empty: ReactNode;
  children: ReactNode[];
  /** Whether the order means something, so each card has its number. */
  numbered?: boolean;
  /** Its name in `data-show`. */
  show?: string;
  /** Shown instead of the cards, such as while putting them in order. */
  instead?: ReactNode;
}

/** A heading with one line of cards that moves sideways when they don't all fit. */
export function GameRow({ title, note, link, empty, children, numbered = false, show, instead }: Props) {
  const id = useId();
  const row = useRef<HTMLUListElement & HTMLOListElement>(null);
  const List = numbered ? 'ol' : 'ul';
  const hasCards = children.length > 0 && !instead;
  const [ends, setEnds] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const start = el.scrollLeft <= 1;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
    setEnds((old) => (old.start === start && old.end === end ? old : { start, end }));
  }, []);

  useEffect(() => {
    measure();
    if (!row.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(row.current);
    return () => observer.disconnect();
  }, [measure, children.length, hasCards]);

  const glide = useSideways(row, hasCards);

  const move = (direction: 1 | -1) => {
    const el = row.current;
    if (!el || !glide.current) return;
    const [first, second] = el.children;
    if (!first || !second) return;
    const card = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    // Counted from where the row is going, so quick presses add up.
    glide.current.to(nextStop(glide.current.target(), el.clientWidth, card, direction), calm());
  };

  const arrow = (direction: 1 | -1, label: string, stopped: boolean) => (
    <button
      type="button"
      className="arrow"
      aria-label={`${title}: ${label}`}
      aria-disabled={stopped}
      onClick={() => !stopped && move(direction)}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={direction === 1 ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} />
      </svg>
    </button>
  );

  return (
    <section className="game-row" aria-labelledby={id} data-show={show}>
      <div className="row-head">
        <h2 id={id}>{title}</h2>
        {note && <p>{note}</p>}
        <div className="row-actions">
          {hasCards && !(ends.start && ends.end) && (
            <>
              {arrow(-1, 'back', ends.start)}
              {arrow(1, 'more', ends.end)}
            </>
          )}
          {link && (
            <button type="button" className="button" onClick={link.go}>
              {link.label}
            </button>
          )}
        </div>
      </div>
      {instead ?? (children.length ? (
        <List className={numbered ? 'cards cards-numbered' : 'cards'} ref={row} onScroll={measure}>
          {children}
        </List>
      ) : (
        <div className="row-empty">{empty}</div>
      ))}
    </section>
  );
}
