import type { CSSProperties, ReactNode } from 'react';
import type { Season } from '../../shared/seasons';

const rays = (count: number, from: number, to: number) => {
  const at = (ray: number, distance: number) => {
    const angle = (ray / count) * 2 * Math.PI;
    return `${(Math.sin(angle) * distance).toFixed(1)} ${(-Math.cos(angle) * distance).toFixed(1)}`;
  };
  return Array.from({ length: count }, (_, ray) => `M${at(ray, from)}L${at(ray, to)}`).join('');
};
/** Every other ray is shorter, like a real firework. */
const BURST = `${rays(9, 52, 92)}${rays(9, 26, 40)}`;
const DOTS = rays(12, 64, 64.1);

/** Where each firework goes off, in per cent of the page, how big it is, when, and in which of the three colours. All stay clear of the words. */
const FIREWORKS = [
  { x: 24, y: 28, size: 230, after: 0, colour: 1 },
  { x: 77, y: 24, size: 260, after: 160, colour: 2 },
  { x: 12, y: 56, size: 170, after: 380, colour: 3 },
  { x: 88, y: 58, size: 190, after: 520, colour: 1 },
  { x: 42, y: 14, size: 190, after: 700, colour: 3 },
  { x: 62, y: 15, size: 160, after: 900, colour: 2 },
  { x: 27, y: 84, size: 200, after: 280, colour: 2 },
  { x: 72, y: 85, size: 180, after: 440, colour: 3 },
];

function Fireworks() {
  return FIREWORKS.map(({ x, y, size, after, colour }) => (
    <span key={x} className="firework" style={{ '--x': `${x}%`, '--y': `${y}%`, '--size': `${size}px`, '--after': `${after}ms`, '--colour': `var(--glow-${colour}, var(--pri))` } as CSSProperties}>
      <i />
      <svg viewBox="-100 -100 200 200">
        <path d={BURST} strokeWidth="5" />
      </svg>
      <svg viewBox="-100 -100 200 200">
        <path d={DOTS} strokeWidth="9" />
      </svg>
    </span>
  ));
}

const SCENES: Record<Season['id'], () => ReactNode> = { 'new-year': Fireworks };

/** What happens behind Nimbus on the loading screen at a time of year. It is only to look at, so screen readers skip it. */
export function Festivities({ season }: { season: Season }) {
  const Scene = SCENES[season.id];
  return (
    <div className="festivities" aria-hidden="true">
      <Scene />
    </div>
  );
}
