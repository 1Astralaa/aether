import { useState } from 'react';
import type { PastPlay } from '../../shared/home';
import { clockTime, dayLabel, playLength } from '../lib/game';

/** How many show at first. */
const FEW = 5;

/** The last times a game was played, newest first. `open` is whether it's running now. */
export function PlayHistory({ plays, open, now }: { plays: PastPlay[]; open: boolean; now: Date }) {
  const [all, setAll] = useState(false);
  return (
    <section className="game-section" aria-labelledby="play-history">
      <h2 id="play-history">Play history</h2>
      <p>Each time Aether timed this game, newest first.</p>
      <ul className="history" id="play-history-list">
        {(all ? plays : plays.slice(0, FEW)).map((play, at) => (
          <li key={play.started}>
            <span>{dayLabel(play.started, now)}</span>
            <span>Started at {clockTime(play.started)}</span>
            <span>{playLength(play, open && at === 0)}</span>
          </li>
        ))}
      </ul>
      {plays.length > FEW && (
        <button type="button" className="button" aria-expanded={all} aria-controls="play-history-list" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${plays.length}`}
        </button>
      )}
    </section>
  );
}
