import type { CSSProperties } from 'react';
import letter from '../../../assets/loading/a.svg';
import body from '../../../assets/loading/body.svg';
import cape from '../../../assets/loading/cape.svg';
import foot from '../../../assets/loading/foot.svg';
import head from '../../../assets/loading/head.svg';
import pawLeft from '../../../assets/loading/paw-left.svg';
import pawRight from '../../../assets/loading/paw-right.svg';
import ring from '../../../assets/loading/ring.svg';
import star from '../../../assets/loading/star.svg';
import { Progress } from './Progress';

/** A part of him. The outer layer moves in the jump, and the picture inside it moves as he runs. */
const part = (src: string, name: string) => (
  <span className={name}>
    <img src={src} alt="" draggable={false} decoding="sync" />
  </span>
);

/**
 * A bar that the mascot fills by running along it to the A. At the end he jumps on, and the ring and star finish the logo.
 * The styles do all the moving, from `--to`.
 */
export function Journey({ label, value }: { label: string; value: number }) {
  return (
    <div className="journey" data-done={value >= 100} style={{ '--to': value / 100 } as CSSProperties}>
      <Progress label={label} value={value} />
      {part(letter, 'journey-letter')}
      {part(ring, 'journey-ring')}
      {part(star, 'journey-star')}
      <span className="journey-run">
        <span className="journey-across">
          <span className="journey-up">
            <span className="journey-squash">
              {part(foot, 'journey-foot journey-back')}
              {part(foot, 'journey-foot')}
              {part(body, 'journey-body')}
              {part(cape, 'journey-cape')}
              {part(head, 'journey-head')}
              {part(pawLeft, 'journey-paw-left')}
              {part(pawRight, 'journey-paw-right')}
            </span>
          </span>
        </span>
      </span>
    </div>
  );
}
