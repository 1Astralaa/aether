import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import blanket from '../../../assets/figure/blanket.svg';
import asleep from '../../../assets/figure/head-asleep.svg';
import star from '../../../assets/figure/star.svg';
import { firstMoment, isNight, nextMoment, noticed, onFloor, poked, stillMoment, type Act, type Moment, type Reaction } from '../lib/mascot';
import { useSteady } from '../lib/steady';
import { Figure, part } from './Figure';
import { Hat } from './Hat';

/** How long the pointer has to stay on him, in milliseconds, so that passing over him or scrolling does nothing. */
const REST = 100;
/** How long he then leaves the pointer alone. */
const ENOUGH = 1200;

/** What he was doing when Home was last open, and when that was. Only kept until Aether closes. */
let before: { moment: Moment; at: number } | undefined;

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

const Heart = () => (
  <b>
    <svg viewBox="0 0 24 24" width="14" height="14">
      <path d="M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7.5-10 13Z" />
    </svg>
  </b>
);

/** Nimbus doing one thing. The styles for .critter, around it, move the parts. */
export function Pose({ act, now, children }: { act: Act; now: Date; children?: ReactNode }) {
  return (
    <span className="critter-turn">
      <span className="critter-up">
        <Figure face={act === 'sleep' ? asleep : undefined} behind={part(blanket, 'critter-blanket')} extra={<Hat now={now} />} />
        {act === 'star' && part(star, 'critter-star')}
        {children}
      </span>
    </span>
  );
}

/**
 * Nimbus, the mascot, on Home, with a life of his own. He is only there to look at, so screen readers skip him and the keyboard passes him by.
 * `busy` is while a game is open, when he keeps still so that Aether does as little as it can. `floor` is for his own room, where he has no edge to look over.
 */
export function Critter({ now, busy, roams = false, floor = false }: { now: Date; busy: boolean; roams?: boolean; floor?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const clock = useRef(now);
  const settle = (next: Moment, at: Date) => (floor ? onFloor(next, at) : next);
  const [moment, setMoment] = useState<Moment>(() => settle(firstMoment(now, before && { moment: before.moment, away: performance.now() - before.at }, roams ? Infinity : 0), now));
  const quiet = useQuiet();
  const seen = useSeen(track);
  const still = quiet || busy;
  const night = isNight(now);

  useEffect(() => {
    clock.current = now;
  }, [now]);

  const latest = useRef(moment);
  useEffect(() => {
    latest.current = moment;
  }, [moment]);
  useEffect(() => () => void (before = { moment: latest.current, at: performance.now() }), []);

  const room = useSteady(() => (roams ? (track.current?.clientWidth ?? 0) : 0));

  const carryOn = useSteady((before: Moment) => settle(nextMoment(before, clock.current, room()), clock.current));

  // Only when he starts something new, so that Home being drawn again for another reason doesn't hold him up.
  useEffect(() => {
    if (still || !seen) return;
    const timer = setTimeout(() => setMoment(carryOn), moment.lasts);
    return () => clearTimeout(timer);
  }, [moment, still, seen, carryOn]);

  // Goes to bed, or gets up, as soon as the clock says so.
  const wasNight = useRef(night);
  useEffect(() => {
    if (wasNight.current === night) return;
    wasNight.current = night;
    setMoment((before) => carryOn({ ...before, runs: 0 }));
  }, [night, carryOn]);

  /** Where along his edge he is now, even in the middle of a run. */
  const place = useSteady(() => {
    const [edge, he] = [track.current?.getBoundingClientRect(), track.current?.querySelector('.critter-place')?.getBoundingClientRect()];
    return edge?.width && he ? Math.min(1, Math.max(0, (he.left - edge.left) / edge.width)) : 0;
  });

  // He notices the pointer once each time it comes to him.
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lately = useRef<{ reaction?: Reaction; ended: number }>({ ended: 0 });
  const leave = () => {
    clearTimeout(resting.current);
    resting.current = undefined;
  };
  useEffect(() => leave, []);
  const come = (event: PointerEvent) => {
    // The page scrolling under a pointer that is still also counts as it coming to him, but only a real move has a distance.
    if (event.pointerType !== 'mouse' || event.buttons || resting.current !== undefined || (!event.movementX && !event.movementY)) return;
    resting.current = setTimeout(() => {
      if (performance.now() < lately.current.ended) return;
      const next = noticed(moment, place(), room(), lately.current.reaction);
      if (!next) return;
      lately.current = { reaction: next.reaction, ended: performance.now() + next.lasts + ENOUGH };
      setMoment(next);
    }, REST);
  };
  const hop = () => {
    leave();
    setMoment((before) => poked(before, clock.current, place(), room()));
  };

  const { act, at, left, lasts, reaction } = still ? settle(stillMoment(now, roams ? Infinity : 0), now) : moment;
  return (
    <div className="critter" ref={track} data-act={act} data-reaction={reaction} data-left={left} data-still={still} data-paused={!seen} aria-hidden="true" style={{ '--at': at, '--lasts': `${lasts}ms` } as CSSProperties}>
      <span className="critter-place">
        <Pose act={act} now={now}>
          {!still && <span className="critter-touch" onPointerMove={come} onPointerLeave={leave} onClick={hop} />}
          {reaction === 'gift' && part(star, 'critter-gift')}
        </Pose>
        {(reaction === 'love' || reaction === 'dream') && (
          <span className="critter-hearts">
            <Heart />
            <Heart />
            {reaction === 'love' && <Heart />}
          </span>
        )}
        {act === 'sleep' && reaction !== 'dream' && (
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
