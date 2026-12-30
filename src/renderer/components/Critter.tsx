import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import blanket from '../../../assets/figure/blanket.svg';
import asleep from '../../../assets/figure/head-asleep.svg';
import hat from '../../../assets/figure/hat.svg';
import star from '../../../assets/figure/star.svg';
import { firstMoment, isNight, nextMoment, poked, stillMoment, wearsHat, type Act, type Moment } from '../lib/mascot';
import { useSteady } from '../lib/steady';
import { Figure, part } from './Figure';

const QUIET = '(prefers-reduced-motion: reduce)';

/** Whether animations are turned off in Windows. */
export function useQuiet(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(QUIET);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => matchMedia(QUIET).matches,
  );
}

/** Whether Aether's window and this part of the page can be seen. */
export function useSeen(part: React.RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    let near = true;
    const look = () => setSeen(near && document.visibilityState === 'visible');
    const watcher = new IntersectionObserver(([entry]) => {
      near = entry!.isIntersecting;
      look();
    });
    if (part.current) watcher.observe(part.current);
    document.addEventListener('visibilitychange', look);
    return () => {
      watcher.disconnect();
      document.removeEventListener('visibilitychange', look);
    };
  }, [part]);
  return seen;
}

/** Nimbus doing one thing. The styles for .critter, around it, move the parts. */
export function Pose({ act, now, children }: { act: Act; now: Date; children?: ReactNode }) {
  return (
    <span className="critter-turn">
      <span className="critter-up">
        <Figure face={act === 'sleep' ? asleep : undefined} behind={part(blanket, 'critter-blanket')} extra={wearsHat(now) && part(hat, 'critter-hat')} />
        {act === 'star' && part(star, 'critter-star')}
        {children}
      </span>
    </span>
  );
}

/**
 * Nimbus, the mascot, on Home, with a life of his own. He is only there to look at, so screen readers skip him and the keyboard passes him by.
 * `busy` is while a game is open, when he keeps still so that Aether does as little as it can.
 */
export function Critter({ now, busy, roams = false }: { now: Date; busy: boolean; roams?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const clock = useRef(now);
  const [moment, setMoment] = useState<Moment>(() => firstMoment(now));
  const quiet = useQuiet();
  const seen = useSeen(track);
  const still = quiet || busy;
  const night = isNight(now);

  useEffect(() => {
    clock.current = now;
  }, [now]);

  const room = useSteady(() => (roams ? (track.current?.clientWidth ?? 0) : 0));

  // Only when he starts something new, so that Home being drawn again for another reason doesn't hold him up.
  useEffect(() => {
    if (still || !seen) return;
    const timer = setTimeout(() => setMoment((before) => nextMoment(before, clock.current, room())), moment.lasts);
    return () => clearTimeout(timer);
  }, [moment, still, seen, room]);

  // Goes to bed, or gets up, as soon as the clock says so.
  const wasNight = useRef(night);
  useEffect(() => {
    if (wasNight.current === night) return;
    wasNight.current = night;
    setMoment((before) => nextMoment({ ...before, runs: 0 }, clock.current, room()));
  }, [night, room]);

  const { act, at, left, lasts } = still ? stillMoment(now, roams ? Infinity : 0) : moment;
  return (
    <div className="critter" ref={track} data-act={act} data-left={left} data-still={still} data-paused={!seen} aria-hidden="true" style={{ '--at': at, '--lasts': `${lasts}ms` } as CSSProperties}>
      <span className="critter-place">
        <Pose act={act} now={now}>
          {!still && <span className="critter-touch" onClick={() => setMoment((before) => poked(before, clock.current))} />}
        </Pose>
        {act === 'sleep' && (
          <span className="critter-snore">
            <b>z</b>
            <b>z</b>
            <b>z</b>
          </span>
        )}
      </span>
    </div>
  );
}
