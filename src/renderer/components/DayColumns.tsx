import type { CSSProperties } from 'react';
import { timePlayed } from '../lib/game';
import { weekday } from '../lib/profile';

/** A column for each day, oldest first. The last one is today. */
export function DayColumns({ days }: { days: { day: string; minutes: number }[] }) {
  const longest = Math.max(...days.map(({ minutes }) => minutes), 1);
  // Over more than a week, the name of a day isn't enough to tell which one it is.
  const long = days.length > 7;
  const date = (day: string) => Number(day.slice(-2));
  return (
    <ol className="week-days" data-long={long}>
      {days.map(({ day, minutes }, at) => {
        const today = at === days.length - 1;
        return (
          <li key={day}>
            <span className="unseen">
              {today ? 'Today' : `${weekday(day)}${long ? ` ${date(day)}` : ''}`}: {minutes ? timePlayed(minutes) : 'nothing'}
            </span>
            <span className="week-column" aria-hidden="true">
              {minutes > 0 && timePlayed(minutes)}
              <span style={{ '--share': minutes / longest } as CSSProperties} />
            </span>
            <span aria-hidden="true">{today ? 'Today' : `${weekday(day, 'short')}${long ? ` ${date(day)}` : ''}`}</span>
          </li>
        );
      })}
    </ol>
  );
}
