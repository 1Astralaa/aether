import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import star from '../../../assets/figure/star.svg';
import { nextRide, startRide, type RideStatus } from '../lib/riding';
import { useSteady } from '../lib/steady';
import { Pose, useQuiet, useSeen } from './Critter';
import { part } from './Figure';

interface Props {
  status: RideStatus;
  /** How much is done. When it changes, he catches a star. */
  done: number;
  /** How far along the bar he is, from 0 to 1. */
  at: number;
  now: Date;
  /** Whether he keeps still, so that Aether does as little as it can while a game is open. */
  busy: boolean;
  /** The bar he rides on. */
  children: ReactNode;
}

/** A bar with Nimbus riding along the end of what's done. He is only there to look at: the bar and the words beside it say how it's going. */
export function Ride({ status, done, at, now, busy, children }: Props) {
  const place = useRef<HTMLSpanElement>(null);
  const [ride, setRide] = useState(() => startRide(status, done));
  if (ride.status !== status) setRide(startRide(status, done));
  const seen = useSeen(place);
  const still = useQuiet() || busy;

  // Only when he starts something new, so that the numbers changing doesn't hold him up.
  const next = useSteady(() => setRide((before) => nextRide(before, done)));
  useEffect(() => {
    if (still || !seen) return;
    const timer = setTimeout(next, ride.lasts);
    return () => clearTimeout(timer);
  }, [ride, still, seen, next]);

  const { act, moves } = still ? startRide(status, done) : ride;
  return (
    <span className="ride">
      <span className="critter" ref={place} data-act={act} data-resting={!moves} data-still={still} data-paused={!seen} aria-hidden="true" style={{ '--at': at } as CSSProperties}>
        <span className="critter-place">
          <Pose act={act === 'catch' ? 'sit' : act} now={now}>
            {act === 'catch' && part(star, 'ride-star')}
          </Pose>
          {act === 'sleep' && moves && (
            <span className="critter-snore">
              <b>z</b>
              <b>z</b>
              <b>z</b>
            </span>
          )}
        </span>
      </span>
      {children}
    </span>
  );
}
