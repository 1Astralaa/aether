import { useEffect, useRef, useState } from 'react';
import type { ProfileAchievement } from '../../shared/home';
import { count, dayLabel, rarityLine } from '../lib/game';
import { findUnlocked, FRAMES, sortUnlocked, type SortShown } from '../lib/room';
import { Picture } from './Achievements';

/** How many to list before the owner asks for more. Someone can have thousands. */
const FIRST = 24;

interface Props {
  id: string;
  unlocked: ProfileAchievement[];
  wall: ProfileAchievement[];
  /** Whether the owner has chosen, instead of Aether. */
  chosen: boolean;
  now: Date;
  put: (one: ProfileAchievement, up: boolean) => void;
  reset: () => void;
  close: () => void;
}

/** Where the owner chooses which achievements go on the wall of Nimbus's room. */
export function ChooseShown({ id, unlocked, wall, chosen, now, put, reset, close }: Props) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortShown>('rarest');
  const [most, setMost] = useState(FIRST);
  const panel = useRef<HTMLElement>(null);
  // Tells a screen reader what opened, and starts keyboard use from here.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);

  const found = sortUnlocked(findUnlocked(unlocked, query), sort);
  const full = wall.length >= FRAMES;
  const order = (by: SortShown, label: string) => (
    <button type="button" className="chip" aria-pressed={sort === by} onClick={() => setSort(by)}>
      {label}
    </button>
  );

  return (
    <section id={id} className="customise room-choose" ref={panel} tabIndex={-1} aria-labelledby={`${id}-title`} onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Otherwise it would leave the page too.
        event.preventDefault();
        close();
      }}>
      <h2 id={`${id}-title`}>Choose what’s on the wall</h2>
      <p role="status">{full ? `All ${FRAMES} frames are full. Take one down to put up another.` : `${wall.length} of ${FRAMES} frames used.`}</p>
      <div className="room-find">
        <input type="search" className="name-field" aria-label="Search your achievements" placeholder="Search by name or game" autoComplete="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
        <div role="group" aria-label="Order">
          {order('rarest', 'Rarest first')}
          {order('newest', 'Newest first')}
        </div>
      </div>
      <ul className="achievements">
        {found.slice(0, most).map((one) => {
          const up = wall.includes(one);
          return (
            <li key={`${one.gameId} ${one.id}`} className="achievement">
              <Picture src={one.picture} unlocked />
              <div className="achievement-text">
                <h3 className="card-name">{one.name}</h3>
                <p className="card-quiet">{one.game}</p>
                {one.rarity !== null && <p className="card-quiet">{rarityLine(one.rarity)}</p>}
                {one.unlockedAt && <p className="card-quiet">{dayLabel(one.unlockedAt, now)}</p>}
              </div>
              <button type="button" className="button" aria-pressed={up} aria-label={`${up ? 'Take down' : 'Put up'} ${one.name}`} disabled={!up && full} onClick={() => put(one, !up)}>
                {up ? 'Take down' : 'Put up'}
              </button>
            </li>
          );
        })}
      </ul>
      {!found.length && <p>No achievements match “{query}”. Try the name of a game.</p>}
      <div className="customise-end">
        {found.length > most && (
          <button type="button" className="button" onClick={() => setMost(most + FIRST)}>
            Show more, {count(found.length - most)} left
          </button>
        )}
        {chosen && (
          <button
            type="button"
            className="button"
            onClick={() => {
              // This button goes away, so the keyboard needs somewhere else to be.
              panel.current?.focus({ preventScroll: true });
              reset();
            }}
          >
            Put up my rarest
          </button>
        )}
        <button type="button" className="button button-main" onClick={close}>
          Done
        </button>
      </div>
    </section>
  );
}
