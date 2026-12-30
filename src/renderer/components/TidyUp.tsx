import { useEffect, useRef } from 'react';
import { PLAYED, type PlayedFilter } from '../lib/suggest';

interface Props {
  played: PlayedFilter;
  setPlayed: (played: PlayedFilter) => void;
  /** How many games each choice would show. */
  count: (played: PlayedFilter) => number;
  /** How many of the games showing aren't hidden yet. */
  left: number;
  hideAll: () => void;
  done: () => void;
}

const CHOICES = Object.entries(PLAYED) as [Exclude<PlayedFilter, 'any'>, string][];

/** Shown above the games while the owner chooses which to hide. */
export function TidyUp({ played, setPlayed, count, left, hideAll, done }: Props) {
  const panel = useRef<HTMLElement>(null);
  // Tells a screen reader what opened, and starts keyboard use from here.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);

  return (
    <section className="edit-collection" ref={panel} tabIndex={-1} aria-label="Tidy up">
      <p>Choose games to hide. This only changes Aether: nothing is uninstalled, and you can show them again at any time.</p>
      <div role="group" aria-label="How much you’ve played" className="tidy-choices">
        {CHOICES.map(([id, label]) => (
          <button key={id} type="button" className="chip" aria-pressed={played === id} onClick={() => setPlayed(played === id ? 'any' : id)}>
            {label} <span>{count(id)}</span>
          </button>
        ))}
      </div>
      {/* Only once the list is narrowed, so that one press can't hide the whole library. */}
      {played !== 'any' && (
        <button type="button" className="button" aria-disabled={!left} onClick={left ? hideAll : undefined}>
          {left ? `Hide all ${left}` : 'All hidden'}
        </button>
      )}
      <button type="button" className="button button-main" onClick={done}>
        Done
      </button>
    </section>
  );
}
