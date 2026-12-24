import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

interface Props {
  title: string;
  note?: string;
  link: { label: string; go: () => void };
  /** Shown instead of the row when there are no cards. */
  empty: ReactNode;
  children: ReactNode[];
}

/** A heading with one line of cards that moves sideways when they don't all fit. */
export function GameRow({ title, note, link, empty, children }: Props) {
  const id = useId();
  const row = useRef<HTMLUListElement>(null);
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
  }, [measure, children.length]);

  const move = (direction: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' });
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
    <section className="game-row" aria-labelledby={id}>
      <div className="row-head">
        <h2 id={id}>{title}</h2>
        {note && <p>{note}</p>}
        <div className="row-actions">
          {!(ends.start && ends.end) && (
            <>
              {arrow(-1, 'back', ends.start)}
              {arrow(1, 'more', ends.end)}
            </>
          )}
          <button type="button" className="button" onClick={link.go}>
            {link.label}
          </button>
        </div>
      </div>
      {children.length ? (
        <ul className="cards" ref={row} onScroll={measure}>
          {children}
        </ul>
      ) : (
        <div className="row-empty">{empty}</div>
      )}
    </section>
  );
}
