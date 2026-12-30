import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Recap } from '../../shared/home';
import { timePlayed } from '../lib/game';
import { achievementsLine, achievementsTitle, againLine, busiestMonth, isYear, longestLine, missedLine, monthName, recapTitle, sessionsLine, shareLine, stagesOf, startLine, storeName, totalLine, type Stage } from '../lib/recap';
import { Cover } from './Cover';

interface Props {
  recap: Recap;
  /** Whether it's still in the top bar. */
  open: boolean;
  close: () => void;
}

/** Lets the styles bring in one line after another. */
const turn = (index: number, share: number) => ({ '--turn': index, '--share': `${share * 100}%` }) as CSSProperties;

/** A month or year of play, filling the window one stage at a time. */
export function RecapView({ recap, open, close }: Props) {
  const stages = stagesOf(recap);
  const [at, setAt] = useState(0);
  const last = stages.length - 1;
  const next = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stage = stages[at]!;
  const top = recap.games[0];

  const go = (to: number) => {
    setAt(Math.min(Math.max(to, 0), last));
    // Back and Skip go away at each end, so keep the keyboard's place.
    if (to <= 0 || to >= last) next.current?.focus();
  };

  useEffect(() => next.current?.focus(), []);
  // Each stage starts from its top, for windows too small to show all of it.
  useEffect(() => {
    // Newer browsers answer with a promise, which React would take for a clean-up.
    void scroller.current?.scrollTo(0, 0);
  }, [at]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === 'ArrowRight') go(at + 1);
      else if (event.key === 'ArrowLeft') go(at - 1);
      else if (event.key === 'Escape') at === last ? close() : go(last);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const parts: Record<Stage, () => ReactNode> = {
    start: () => (
      <>
        <p className="recap-lead">{recapTitle(recap.id)}</p>
        <h2 className="recap-big">Your {isYear(recap.id) ? 'year' : 'month'} in games</h2>
        <p className="recap-note">{startLine(recap)}</p>
      </>
    ),
    total: () => (
      <>
        <p className="recap-lead">You played for</p>
        <h2 className="recap-huge">{timePlayed(recap.minutes)}</h2>
        <p className="recap-note">{[totalLine(recap), missedLine(recap)].filter(Boolean).join(' ')}</p>
      </>
    ),
    games: () => (
      <>
        <h2>Your top {recap.games.length} games</h2>
        <ol className="recap-games">
          {recap.games.map((game, index) => (
            <li key={game.id} style={turn(index, game.minutes / top!.minutes)}>
              <span className="recap-place">{index + 1}</span>
              <Cover src={game.cover} name={game.name} />
              <span className="recap-name">{game.name}</span>
              <span className="recap-bar" aria-hidden="true" />
              <span className="recap-time">{timePlayed(game.minutes)}</span>
            </li>
          ))}
        </ol>
      </>
    ),
    top: () => (
      <div className="recap-top">
        <div>
          <p className="recap-lead">Your game of the {isYear(recap.id) ? 'year' : 'month'}</p>
          <h2 className="recap-big">{top!.name}</h2>
          <p className="recap-note">
            {timePlayed(top!.minutes)}
            {sessionsLine(top!.sessions)}. {shareLine(top!.minutes, recap.minutes)}
          </p>
        </div>
        <Cover src={top!.hero ?? top!.cover} name={top!.name} />
      </div>
    ),
    stores: () => (
      <>
        <h2>Where you played</h2>
        <ol className="recap-stores">
          {recap.stores.map(({ store, minutes }, index) => (
            <li key={store} style={turn(index, minutes / recap.stores[0]!.minutes)}>
              <span className="recap-name">{storeName(store)}</span>
              <span className="recap-bar" aria-hidden="true" />
              <span className="recap-time">{timePlayed(minutes)}</span>
            </li>
          ))}
        </ol>
      </>
    ),
    months: () => {
      const busiest = busiestMonth(recap.months);
      return (
        <>
          <p className="recap-lead">Your busiest month</p>
          <h2 className="recap-big">{monthName(busiest)}</h2>
          <ol className="recap-months">
            {recap.months.map((minutes, month) => (
              <li key={month} data-busiest={month === busiest} style={turn(month, minutes / recap.months[busiest]!)}>
                <span className="unseen">
                  {monthName(month)}: {timePlayed(minutes)}
                </span>
                <span className="recap-month-time" aria-hidden="true">
                  {month === busiest && timePlayed(minutes)}
                </span>
                <span className="recap-column" aria-hidden="true">
                  <span />
                </span>
                <span aria-hidden="true">{monthName(month, 'short')}</span>
              </li>
            ))}
          </ol>
        </>
      );
    },
    longest: () => (
      <>
        <p className="recap-lead">Your longest session</p>
        <h2 className="recap-huge">{timePlayed(recap.longest!.minutes)}</h2>
        <p className="recap-note">{longestLine(recap)}</p>
      </>
    ),
    achievements: () => (
      <>
        <p className="recap-lead">You unlocked</p>
        <h2 className="recap-big">{achievementsTitle(recap.achievements!.count)}</h2>
        <p className="recap-note">{achievementsLine(recap)}</p>
      </>
    ),
    summary: () => (
      <>
        <h2>{recapTitle(recap.id)}</h2>
        <div className="recap-summary">
          {top && <Cover src={top.hero ?? top.cover} name={top.name} />}
          <dl>
            {(
              [
                ['Total time', timePlayed(recap.minutes)],
                ['Top game', top?.name],
                ['Top platform', recap.stores[0] && storeName(recap.stores[0].store)],
                ['Longest session', recap.longest && timePlayed(recap.longest.minutes)],
                ['Achievements', recap.achievements?.count.toLocaleString('en-GB')],
              ] as const
            ).map(
              ([label, value]) =>
                value && (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
        </div>
        <p className="recap-note">{againLine(recap, open)}</p>
      </>
    ),
  };

  return (
    <div className="recap" role="dialog" aria-modal="true" aria-label={`${recapTitle(recap.id)} recap`}>
      <div className="recap-head">
        <div className="recap-steps" role="img" aria-label={`Stage ${at + 1} of ${stages.length}`}>
          {stages.map((one, index) => (
            <span key={one} data-done={index <= at} />
          ))}
        </div>
        {at < last && (
          <button type="button" className="button" onClick={() => go(last)}>
            Skip to the end
          </button>
        )}
      </div>
      <div className="recap-stage" ref={scroller} aria-live="polite">
        <div key={stage} className="recap-content">
          {parts[stage]()}
        </div>
      </div>
      <div className="recap-foot">
        {at > 0 && (
          <button type="button" className="button" onClick={() => go(at - 1)}>
            Back
          </button>
        )}
        <button type="button" ref={next} className="button recap-next" onClick={() => (at === last ? close() : go(at + 1))}>
          {at === last ? 'Done' : 'Next'}
        </button>
      </div>
    </div>
  );
}
