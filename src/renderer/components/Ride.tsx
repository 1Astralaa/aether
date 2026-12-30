import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import star from '../../../assets/figure/star.svg';
import type { GameDownload } from '../../shared/home';
import { percent } from '../lib/downloads';
import { nextRide, startRide } from '../lib/riding';
import { useSteady } from '../lib/steady';
import { Pose, useQuiet, useSeen } from './Critter';
import { part } from './Figure';

interface Props {
  download: GameDownload;
  now: Date;
  /** While a game is open, when he keeps still so that Aether does as little as it can. */
  busy: boolean;
  /** The bar he rides on. */
  children: ReactNode;
}

/** A download's bar with Nimbus riding along the end of it. He is only there to look at: the bar and the words beside it say how it's going. */
export function Ride({ download, now, busy, children }: Props) {
  const place = useRef<HTMLSpanElement>(null);
  const done = percent(download) ?? 0;
  const { status } = download;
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
      <span className="critter" ref={place} data-act={act} data-resting={!moves} data-still={still} data-paused={!seen} aria-hidden="true" style={{ '--at': done / 100 } as CSSProperties}>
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
