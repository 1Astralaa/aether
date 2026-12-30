import body from '../../../assets/figure/body.svg';
import cape from '../../../assets/figure/cape.svg';
import foot from '../../../assets/figure/foot.svg';
import head from '../../../assets/figure/head.svg';
import pawLeft from '../../../assets/figure/paw-left.svg';
import pawRight from '../../../assets/figure/paw-right.svg';
import type { ReactNode } from 'react';

/** A part of a drawing. The outer layer holds a pose or a jump, and the picture inside it moves as he runs. */
export const part = (src: string, name: string) => (
  <span className={name}>
    <img src={src} alt="" draggable={false} decoding="sync" />
  </span>
);

/** The mascot in parts, for where he moves. `behind` goes under his head, and `face` and `extra` over it. */
export function Figure({ behind, face = head, extra }: { behind?: ReactNode; face?: string; extra?: ReactNode }) {
  return (
    <span className="figure">
      {part(foot, 'figure-foot figure-back')}
      {part(foot, 'figure-foot')}
      {part(body, 'figure-body')}
      {part(cape, 'figure-cape')}
      {behind}
      {part(face, 'figure-head')}
      {extra}
      {part(pawLeft, 'figure-paw-left')}
      {part(pawRight, 'figure-paw-right')}
    </span>
  );
}
