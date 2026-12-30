import type { ReactNode } from 'react';
import mascot from '../../../assets/mascot.svg';

/** Nimbus, Aether's mascot. He is only there to look at, so screen readers skip him. */
export function Mascot() {
  return <img className="mascot" src={mascot} alt="" draggable={false} />;
}

/** What a page says when it has nothing to show, with the mascot beside it. */
export function EmptyPage({ children }: { children: ReactNode }) {
  return (
    <div className="row-empty empty-page">
      <Mascot />
      <div>{children}</div>
    </div>
  );
}
