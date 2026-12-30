import type { CSSProperties, ReactNode } from 'react';
import type { Season } from '../../shared/seasons';

/** One of the season's three colours, or the theme's own in High contrast. */
const glow = (colour: number) => `var(--glow-${colour}, var(--pri))`;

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
    <span key={x} className="firework" style={{ '--x': `${x}%`, '--y': `${y}%`, '--size': `${size}px`, '--after': `${after}ms`, '--colour': glow(colour) } as CSSProperties}>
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

interface Piece {
  /** In per cent across the page. */
  x: number;
  size: number;
  colour: number;
  /** How far along it starts, from 0 to 1, so that the page is already full of them. */
  at: number;
  /** How long it takes from one end to the other, in seconds. */
  lasts: number;
}

/** Spread out evenly, though it looks like chance, and the same each time. The middle is left clear for Nimbus and the words. */
const scatter = (count: number, smallest: number, largest: number, slowest: number): Piece[] =>
  Array.from({ length: count }, (_, index) => {
    const [across, near] = [(index * 0.7549 + 0.1) % 1, (index * 0.31 + 0.2) % 1];
    return { x: across * 70 + (across < 0.5 ? 0 : 30), at: (index * 0.5698 + 0.3) % 1, size: Math.round(smallest + near * (largest - smallest)), colour: (index % 3) + 1, lasts: slowest * (1 - near / 2) };
  });

/** Things that fall down the page, or float up it, over and over. */
function Drift({ pieces, up = false, children }: { pieces: Piece[]; up?: boolean; children: (index: number) => ReactNode }) {
  return pieces.map(({ x, size, colour, at, lasts }, index) => (
    <span key={index} className="drift" data-up={up} style={{ '--x': `${x}%`, '--size': `${size}px`, '--colour': glow(colour), '--at': at, '--lasts': `${lasts}s` } as CSSProperties}>
      <svg viewBox="-50 -50 100 100">{children(index)}</svg>
    </span>
  ));
}

const place = (x: number, y: number, size: number, colour: number, after = 0) => ({ '--x': `${x}%`, '--y': `${y}%`, '--size': `${size}px`, '--colour': glow(colour), '--after': `${after}ms` }) as CSSProperties;

const FLAKE = `${rays(6, 0, 44)}${[0, 60, 120, 180, 240, 300].map((turn) => {
  const at = (angle: number, far: number) => `${(Math.sin(((turn + angle) * Math.PI) / 180) * far).toFixed(1)} ${(-Math.cos(((turn + angle) * Math.PI) / 180) * far).toFixed(1)}`;
  return `M${at(-24, 38)}L${at(0, 24)}L${at(24, 38)}`;
}).join('')}`;
const SNOW = scatter(38, 6, 30, 9).map((piece) => ({ ...piece, colour: 3 }));

/** A string of lights along the top. Each colour is its own picture, so that they can take turns. */
const BULBS = Array.from({ length: 60 }, (_, index) => ({ x: index * 60 + 30, y: 24 + 22 * Math.sin((((index % 5) + 0.5) / 5) * Math.PI) }));
const WIRE = Array.from({ length: 12 }, (_, index) => `M${index * 300} 14q150 58 300 0`).join('');

function Snow() {
  return (
    <>
      <Drift pieces={SNOW}>{(index) => (SNOW[index]!.size > 17 ? <path d={FLAKE} fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" /> : <circle r="34" fill="currentColor" />)}</Drift>
      <svg className="lights" viewBox="0 0 3600 90" preserveAspectRatio="xMidYMin slice">
        <path d={WIRE} fill="none" stroke="var(--mute)" strokeWidth="3" />
      </svg>
      {[1, 2, 3].map((colour) => (
        <svg key={colour} className="lights lights-on" viewBox="0 0 3600 90" preserveAspectRatio="xMidYMin slice" style={place(0, 0, 0, colour, colour * -400)}>
          {BULBS.filter((_, index) => (index % 3) + 1 === colour).map(({ x, y }) => (
            <ellipse key={x} cx={x} cy={y + 17} rx="9" ry="13" fill="currentColor" />
          ))}
        </svg>
      ))}
    </>
  );
}

const BAT = 'M0-8L-6-20-9-8C-22-26-50-26-66-8-52-10-42-4-38 8-28 0-18 2-12 12L0 24 12 12C18 2 28 0 38 8 42-4 52-10 66-8 50-26 22-26 9-8L6-20z';
const BATS = [
  { y: 16, size: 90, lasts: 7, at: 0.2 },
  { y: 34, size: 60, lasts: 9, at: 0.72 },
  { y: 9, size: 54, lasts: 10, at: 0.55 },
  { y: 66, size: 76, lasts: 8, at: 0.86 },
  { y: 26, size: 44, lasts: 11, at: 0.36 },
  { y: 74, size: 50, lasts: 10, at: 0.12 },
];

function Pumpkin({ x, size, after }: { x: number; size: number; after: number }) {
  return (
    <svg className="pumpkin" viewBox="-60 -62 120 112" style={place(x, 0, size, 1, after)}>
      <path d="M-4-34C-6-46-2-54 8-58L14-50C8-48 6-42 6-34z" fill="var(--mute)" />
      <path d="M0-34C14-42 32-38 38-32 62-26 62 34 36 42 26 50 10 50 0 44-10 50-26 50-36 42-62 34-62-26-38-32-32-38-14-42 0-34z" fill="currentColor" />
      <path d="M-14-32C-26-14-26 24-14 42M14-32C26-14 26 24 14 42" fill="none" stroke="var(--bg)" strokeWidth="3" opacity="0.35" />
      <path className="pumpkin-face" d="M-30-4L-20-20-10-4zM30-4L20-20 10-4zM-34 10C-16 20 16 20 34 10 30 28 18 36 10 36L6 28H-6L-10 36C-18 36-30 28-34 10z" fill="var(--bg)" />
    </svg>
  );
}

function Haunting() {
  return (
    <>
      <span className="moon" style={place(79, 25, 180, 3)} />
      {BATS.map(({ y, size, lasts, at }) => (
        <span key={y} className="bat" style={{ ...place(0, y, size, 2), '--lasts': `${lasts}s`, '--at': at } as CSSProperties}>
          <svg viewBox="-66 -30 132 60">
            <path d={BAT} fill="currentColor" />
          </svg>
        </span>
      ))}
      <Pumpkin x={13} size={150} after={0} />
      <Pumpkin x={25} size={96} after={120} />
      <Pumpkin x={87} size={170} after={60} />
      <Pumpkin x={74} size={90} after={200} />
    </>
  );
}

const EGGS = [
  { x: 9, size: 92, colour: 1, after: 0 },
  { x: 19, size: 112, colour: 3, after: 180 },
  { x: 30, size: 80, colour: 2, after: 360 },
  { x: 70, size: 84, colour: 3, after: 90 },
  { x: 81, size: 116, colour: 2, after: 270 },
  { x: 91, size: 90, colour: 1, after: 450 },
];

function EggHunt() {
  return (
    <>
      <Drift pieces={scatter(22, 14, 26, 9)}>{() => <path d="M0 42C-36 14-30-28 0-42 30-28 36 14 0 42z" fill="currentColor" />}</Drift>
      {EGGS.map(({ x, size, colour, after }, index) => (
        <svg key={x} className="egg" viewBox="-50 -62 100 124" style={place(x, 0, size, colour, after)}>
          <path d="M0-58C28-58 46-16 46 12 46 42 26 58 0 58S-46 42-46 12C-46-16-28-58 0-58z" fill="currentColor" />
          {index % 2 ? (
            <path d="M-41-10L-27 2-14-10 0 2 14-10 27 2 41-10M-43 26L-28 38-14 26 0 38 14 26 28 38 43 26" fill="none" stroke="var(--bg)" strokeWidth="7" strokeLinejoin="round" />
          ) : (
            [[-18, -20], [16, -24], [0, 6], [-28, 18], [28, 14], [-8, 38], [18, 38]].map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="7" fill="var(--bg)" />)
          )}
        </svg>
      ))}
    </>
  );
}

const HEART = 'M0 42C-62 0-52-42-25-42-10-42 0-30 0-22 0-30 10-42 25-42 52-42 62 0 0 42z';

function Hearts() {
  return (
    <>
      <Drift up pieces={scatter(26, 14, 44, 8)}>{() => <path d={HEART} fill="currentColor" />}</Drift>
      {[place(20, 34, 150, 1), place(81, 30, 120, 2, 250)].map((style, index) => (
        <svg key={index} className="heartbeat" viewBox="-50 -50 100 100" style={style}>
          <path d={HEART} fill="currentColor" />
        </svg>
      ))}
    </>
  );
}

const SCENES: Record<Season['id'], () => ReactNode> = { valentines: Hearts, easter: EggHunt, halloween: Haunting, christmas: Snow, 'new-year': Fireworks };

/** What happens behind Nimbus on the loading screen at a time of year. It is only to look at, so screen readers skip it. */
export function Festivities({ season }: { season: Season }) {
  const Scene = SCENES[season.id];
  return (
    <div className="festivities" aria-hidden="true">
      <Scene />
    </div>
  );
}
