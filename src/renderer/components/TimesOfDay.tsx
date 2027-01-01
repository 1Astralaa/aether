import type { CSSProperties } from 'react';
import type { PlayDays } from '../../shared/home';
import { timePlayed } from '../lib/game';
import { DAY_PARTS, favouriteTime } from '../lib/times';

/** Whether a game is mostly played in the morning, afternoon, evening or at night. Nothing until Aether has timed it for long enough to say. */
export function TimesOfDay({ days }: { days: PlayDays }) {
  const favourite = favouriteTime(days);
  if (!favourite) return null;
  const { times } = days;
  const longest = Math.max(...DAY_PARTS.map(({ part }) => times[part]), 1);
  return (
    <section className="game-section" aria-labelledby="favourite-time">
      <h2 id="favourite-time">Favourite time to play</h2>
      <p>{favourite.line}</p>
      <div className="week">
        <div>
          <p className="stat-value">{favourite.name}</p>
          <p className="stat-note">Going by every time Aether has timed it</p>
        </div>
        <ul className="week-days day-parts">
          {DAY_PARTS.map(({ part, name, hours }) => (
            <li key={part}>
              <span className="unseen">
                {name}, {hours}: {times[part] ? timePlayed(times[part]) : 'nothing'}
              </span>
              <span className="week-column" aria-hidden="true">
                {times[part] > 0 && timePlayed(times[part])}
                <span style={{ '--share': times[part] / longest } as CSSProperties} />
              </span>
              <span aria-hidden="true">{name}</span>
              <span aria-hidden="true" className="day-part-hours">
                {hours}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
