/** A part of the window, in pixels from its top left. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Where Nimbus stands. `x` and `y` are the middle of his feet. */
export interface Stop {
  x: number;
  y: number;
  /** Whether he faces left. */
  left: boolean;
  /** What he stands on. */
  on: 'ground' | 'cloud' | 'target';
}

export interface Bubble {
  x: number;
  y: number;
  side: 'left' | 'right' | 'above' | 'below';
  /** How far along that side of the bubble its tail is. */
  tail: number;
}

/** His size in the units he was drawn in, measured from the middle of his feet. `front` is the way he faces. */
const TALL = 740;
const HAT = 90;
const FRONT = 275;
const BACK = 400;
/** How far in front of him his paw is when he points. */
const PAW = 290;
/** Where his words come from. */
const MOUTH = 420;
const EDGE = 20;
const GAP = 18;

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));

/** The size of one of those units: big enough to be what you look at, but smaller in a small window. */
export const unitFor = (room: Size) => between(0.15, Math.min(room.height * 0.00032, room.width * 0.00022), 0.27);

/**
 * Where he goes for a step. With something to point at he stands on top of it, or on a cloud under it if there's no room above.
 * With nothing, he stands on the ground, the bottom of the page, `along` of the way across.
 */
export function stopFor(target: Box | null, room: Size, ground: number, bubble: Size, hat: boolean, along: number): Stop {
  const unit = unitFor(room);
  const tall = (TALL + (hat ? HAT : 0)) * unit;
  if (!target) return { x: room.width * along, y: ground, left: along > 0.5, on: 'ground' };
  const middle = target.x + target.width / 2;
  // He turns his back to his words, so they need the room behind him.
  const left = middle + BACK * unit + GAP + bubble.width + EDGE <= room.width;
  const x = between(BACK * unit, middle + (left ? PAW : -PAW) * unit, room.width - BACK * unit);
  const under = target.y + target.height + GAP + tall;
  if (under <= ground + EDGE) return { x, y: under, left, on: 'cloud' };
  if (target.y - tall >= 0) return { x: middle, y: target.y, left, on: 'target' };
  return { x: left ? room.width - (BACK + 20) * unit : (BACK + 20) * unit, y: ground, left: !left, on: 'ground' };
}

/** Where his speech bubble goes: beside him where there's room, and never over what he's pointing at. */
export function bubbleFor(stop: Stop, target: Box | null, room: Size, size: Size): Bubble {
  const unit = unitFor(room);
  const [toLeft, toRight] = stop.left ? [FRONT, BACK] : [BACK, FRONT];
  const right = stop.x + toRight * unit + GAP;
  const left = stop.x - toLeft * unit - GAP - size.width;
  const fits = { right: right + size.width + EDGE <= room.width, left: left >= EDGE };
  // Behind him when he points, and in front of him when he only talks.
  const first = (stop.on === 'ground') !== stop.left ? 'right' : 'left';
  const side = fits[first] ? first : first === 'right' ? 'left' : 'right';
  const mouth = stop.y - MOUTH * unit;
  if (fits[side]) {
    const top = stop.on === 'cloud' && target ? target.y + target.height + GAP : EDGE;
    const bottom = stop.on === 'target' && target ? target.y - GAP : room.height - EDGE;
    // In a short window it can reach beside what he points at, but never past the bottom.
    const y = Math.max(EDGE, Math.min(bottom - size.height, Math.max(top, mouth - size.height / 2)));
    return { x: side === 'right' ? right : left, y, side, tail: between(34, mouth - y, size.height - 34) };
  }
  // A narrow window has no room beside him.
  const x = between(EDGE, stop.x - size.width / 2, room.width - size.width - EDGE);
  const tail = between(34, stop.x - x, size.width - 34);
  const above = stop.y - TALL * unit - GAP - size.height;
  if (stop.on !== 'cloud' && above >= 0) return { x, y: above, side: 'above', tail };
  return { x, y: between(0, stop.y + GAP, room.height - size.height), side: 'below', tail };
}

export interface Point {
  x: number;
  y: number;
  /** 1 is his full size. */
  size: number;
}

/** One part of a journey. */
export interface Leg {
  act: 'run' | 'crouch' | 'air' | 'land';
  left: boolean;
  lasts: number;
  /** Where he is at even times through it. */
  path: Point[];
}

const FRAME = 1000 / 60;
/** In pixels a second. */
const RUN = 900;
/** He runs until he is this close, then leaps the rest. */
const LEAP = 280;

const steps = (lasts: number, at: (share: number) => Point): Point[] => {
  const count = Math.max(1, Math.round(lasts / FRAME));
  return Array.from({ length: count + 1 }, (_, index) => at(index / count));
};

/** Sets off gently and slows down at the end. */
const ease = (share: number) => (share < 0.5 ? 2 * share * share : 1 - 2 * (1 - share) ** 2);

function run(from: Point, to: Point): Leg[] {
  const far = Math.abs(to.x - from.x);
  if (far < 2) return [];
  const lasts = between(260, (far / RUN) * 1000, 1300);
  return [{ act: 'run', left: to.x < from.x, lasts, path: steps(lasts, (share) => ({ x: from.x + (to.x - from.x) * ease(share), y: from.y, size: from.size })) }];
}

function leap(from: Point, to: Point): Leg[] {
  const left = to.x < from.x;
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const peak = Math.min(from.y, to.y) - between(50, far * 0.16, 120);
  const [up, down] = [Math.sqrt(from.y - peak), Math.sqrt(to.y - peak)];
  // As long as gravity would take, so a higher leap is a longer one.
  const lasts = between(420, (up + down) * 21, 1000);
  const top = up / (up + down);
  const height = (share: number) => (share < top ? peak + (from.y - peak) * ((top - share) / top) ** 2 : peak + (to.y - peak) * ((share - top) / (1 - top)) ** 2);
  return [
    { act: 'crouch', left, lasts: 140, path: [from, from] },
    { act: 'air', left, lasts, path: steps(lasts, (share) => ({ x: from.x + (to.x - from.x) * share, y: height(share), size: from.size + (to.size - from.size) * share })) },
    { act: 'land', left, lasts: 150, path: [to, to] },
  ];
}

/** How he gets from one place to another: he runs along the ground, and leaps up to and down from anything else. */
export function journey(from: Point, to: Point, ground: number): Leg[] {
  const [starts, ends] = [Math.abs(from.y - ground) < 3, Math.abs(to.y - ground) < 3];
  if (Math.abs(from.y - to.y) < 3 && from.size === to.size && (starts || Math.abs(from.x - to.x) < 60)) return run(from, to);
  const across = to.x - from.x;
  const near = Math.sign(across) * Math.min(Math.abs(across), LEAP);
  if (starts && !ends && from.size === to.size) {
    const edge = { ...from, x: to.x - near };
    return [...run(from, edge), ...leap(edge, to)];
  }
  if (ends && !starts) {
    const down = { ...to, x: from.x + near };
    return [...leap(from, down), ...run(down, to)];
  }
  return leap(from, to);
}
