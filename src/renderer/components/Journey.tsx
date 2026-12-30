import type { CSSProperties } from 'react';
import letter from '../../../assets/loading/a.svg';
import cape from '../../../assets/loading/cape.svg';
import mascot from '../../../assets/loading/mascot.svg';
import ring from '../../../assets/loading/ring.svg';
import star from '../../../assets/loading/star.svg';
import { Progress } from './Progress';

/**
 * A bar that the mascot pulls along to the A. At the end he jumps on, and the ring and star finish the logo.
 * The styles do all the moving, from `--to`, so nothing waits for it.
 */
export function Journey({ label, value }: { label: string; value: number }) {
  const picture = (src: string, name: string) => <img className={name} src={src} alt="" draggable={false} decoding="sync" />;
  return (
    <div className="journey" data-done={value >= 100} style={{ '--to': value / 100 } as CSSProperties}>
      <Progress label={label} value={value} />
      {picture(letter, 'journey-letter')}
      {picture(ring, 'journey-ring')}
      {picture(star, 'journey-star')}
      <span className="journey-rider">
        <span>
          {picture(cape, 'journey-cape')}
          {picture(mascot, 'journey-mascot')}
        </span>
      </span>
    </div>
  );
}
