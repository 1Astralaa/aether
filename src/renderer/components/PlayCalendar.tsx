import { memo, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import type { PlayYear } from '../../shared/home';
import { dayLine, levelOf, LEVELS, months, nextDay, weekdays, yearNote } from '../lib/calendar';
import { PROFILE_ROW_NAMES } from '../lib/layout';
import { weekday } from '../lib/profile';

/** A square for each day of the last year, one column for each week. The more that was played, the darker the green. */
export function PlayCalendar({ year }: { year: PlayYear }) {
  const { days } = year;
  /** The day under the pointer, or the one the keyboard is on. */
  const [shown, setShown] = useState<number | null>(null);
  const day = shown === null ? undefined : days[shown];
  return (
    <section className="game-section" aria-labelledby="play-calendar" data-show="play-calendar">
      <h2 id="play-calendar">{PROFILE_ROW_NAMES.year}</h2>
      <p>{yearNote(year)}</p>
      <div className="calendar">
        <Days days={days} show={setShown} />
        <div className="calendar-foot">
          {/* Each square says this to screen readers itself. */}
          <p aria-hidden="true">{day ? dayLine(day) : 'Point at a day to see what you played.'}</p>
          <ul className="calendar-key" aria-label="What each green means">
            {[{ label: 'Nothing' }, ...LEVELS].map(({ label }, level) => (
              <li key={label}>
                <span className="calendar-day" data-level={level} />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** Kept apart, so that pointing at a day doesn't draw the whole year again. */
const Days = memo(function Days({ days, show }: { days: PlayYear['days']; show: (at: number | null) => void }) {
  const grid = useRef<HTMLDivElement>(null);
  /** The one day that Tab goes to. The arrow keys move from there. */
  const [place, setPlace] = useState<number | null>(null);
  const here = Math.min(place ?? days.length - 1, days.length - 1);
  const dayAt = (event: FocusEvent | PointerEvent) => {
    const at = (event.target as HTMLElement).dataset.at;
    return at === undefined ? null : Number(at);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const next = nextDay(event.key, here, days.length);
    if (next === null) return;
    event.preventDefault();
    setPlace(next);
    grid.current!.querySelector<HTMLElement>(`[data-at="${next}"]`)?.focus();
  };

  return (
    <div className="calendar-year">
      {months(days).map(({ name, week }) => (
        <span key={week} className="calendar-month" style={{ gridColumn: week + 2 }} aria-hidden="true">
          {name}
        </span>
      ))}
      <div
        ref={grid}
        className="calendar-days"
        role="grid"
        aria-label="Time played each day"
        onKeyDown={onKeyDown}
        onFocus={(event) => {
          const at = dayAt(event);
          if (at !== null) setPlace(at);
          show(at);
        }}
        onBlur={() => show(null)}
        onPointerOver={(event) => show(dayAt(event))}
        onPointerLeave={() => show(null)}
      >
        {weekdays(days).map((week, row) => (
          <div key={row} role="row">
            <span role="rowheader" className="calendar-weekday" style={{ gridRow: row + 2 }}>
              {/* Every other one, because they are close together. */}
              <span className={row % 2 ? 'unseen' : undefined}>{week[0] && weekday(week[0].day.day, 'short')}</span>
            </span>
            {week.map(({ day, at }, column) => (
              <span key={day.day} role="gridcell" className="calendar-day" data-level={levelOf(day.minutes)} data-at={at} tabIndex={at === here ? 0 : -1} aria-label={dayLine(day)} style={{ gridRow: row + 2, gridColumn: column + 2 }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
});
