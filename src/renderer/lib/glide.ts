/** How quickly a row catches up with where it's going. Higher is quicker. At 16, a move takes about a third of a second. */
const PULL = 16;
/** The longest step to draw at once, in seconds. After a hold-up the row carries on from where it was instead of jumping. */
const LONGEST_STEP = 0.04;
/** Closer than this, in pixels, and this slow, in pixels a second, counts as there. */
const NEAR = 0.5;
const SLOW = 20;
/** Browsers round where a row is. A bigger difference than this means something else moved it. */
const ROUNDING = 2;

export interface Motion {
  at: number;
  /** In pixels a second. */
  speed: number;
}

/** One step towards `target`. It keeps the speed it has, so a new target bends the movement and never restarts it. */
export function step({ at, speed }: Motion, target: number, seconds: number): Motion {
  const away = at - target;
  const push = speed + PULL * away;
  const fade = Math.exp(-PULL * seconds);
  return { at: target + (away + push * seconds) * fade, speed: (speed - PULL * push * seconds) * fade };
}

export interface Glide {
  /** Where the row is going, or where it is if it isn't moving. */
  target: () => number;
  /** Moves the row there, straight away if `jump` is set. */
  to: (left: number, jump: boolean) => void;
  stop: () => void;
}

/** Moves a row sideways in one flowing movement, however often it's told to go somewhere new. */
export function glideFor(el: HTMLElement): Glide {
  let motion: Motion = { at: 0, speed: 0 };
  let target = 0;
  let frame = 0;
  let last = 0;

  const furthest = () => Math.max(0, el.scrollWidth - el.clientWidth);
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    delete el.dataset.gliding;
  };
  const draw = (now: number) => {
    // The scrollbar, the keyboard or a trackpad has taken over.
    if (Math.abs(el.scrollLeft - motion.at) > ROUNDING) return stop();
    const end = furthest();
    target = Math.min(target, end);
    motion = step(motion, target, Math.min(LONGEST_STEP, Math.max(0, (now - last) / 1000)));
    last = now;
    if (motion.at < 0 || motion.at > end) motion = { at: Math.min(end, Math.max(0, motion.at)), speed: 0 };
    const there = Math.abs(motion.at - target) < NEAR && Math.abs(motion.speed) < SLOW;
    el.scrollLeft = there ? target : motion.at;
    if (there) stop();
    else frame = requestAnimationFrame(draw);
  };

  return {
    target: () => (frame ? target : el.scrollLeft),
    to: (left, jump) => {
      target = Math.min(furthest(), Math.max(0, left));
      if (jump) {
        stop();
        el.scrollLeft = target;
      } else if (!frame) {
        motion = { at: el.scrollLeft, speed: 0 };
        last = performance.now();
        el.dataset.gliding = 'true';
        frame = requestAnimationFrame(draw);
      }
    },
    stop,
  };
}
