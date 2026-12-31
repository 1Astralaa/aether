import type { CSSProperties } from 'react';
import letter from '../../../assets/figure/a.svg';
import hat from '../../../assets/figure/hat.svg';
import ring from '../../../assets/figure/ring.svg';
import star from '../../../assets/figure/star.svg';
import { wearsHat } from '../lib/mascot';
import { Figure, part } from './Figure';
import { Progress } from './Progress';

/**
 * A bar that the mascot fills by running along it to the A. At the end he jumps on, and the ring and star finish the logo.
 * The styles do all the moving, from `--to`.
 */
export function Journey({ label, value, now }: { label: string; value: number; now: Date }) {
  return (
    <div className="journey" data-done={value >= 100} style={{ '--to': value / 100 } as CSSProperties}>
      <Progress label={label} value={value} />
      {part(letter, 'journey-letter')}
      {part(ring, 'journey-ring')}
      {part(star, 'journey-star')}
      <span className="journey-run">
        <span className="journey-across">
          <span className="journey-up">
            <Figure extra={wearsHat(now) && part(hat, 'critter-hat')} />
          </span>
        </span>
      </span>
    </div>
  );
}
