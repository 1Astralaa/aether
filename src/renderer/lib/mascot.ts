/** What Nimbus can be doing. The last five are only for showing what's new. */
export type Act = 'wave' | 'run' | 'hop' | 'look' | 'star' | 'sit' | 'peek' | 'sleep' | 'wake' | 'stand' | 'point' | 'point-down' | 'crouch' | 'air' | 'land';

/** A small thing he does when the pointer is over him. */
export type Reaction = 'love' | 'shy' | 'twirl' | 'gift' | 'duck' | 'snuggle' | 'dream';

export interface Moment {
  act: Act;
  /** Where he is along his edge, from 0 at the left to 1 at the right. */
  at: number;
  /** Whether he faces left. */
  left: boolean;
  /** How long until he does something else, in milliseconds. */
  lasts: number;
  /** How many times he has run since his last break. */
  runs: number;
  /** What he's doing about the pointer, on top of `act`. */
  reaction?: Reaction;
  /** What he goes back to afterwards. */
  then?: Moment;
}

const SECOND = 1000;
/** In pixels a second. */
const SPEED = 190;
const BREAKS: Act[] = ['sit', 'peek', 'star', 'look'];
/** How long each reaction takes, in milliseconds. The styles take as long. */
const REACTIONS: Record<Reaction, number> = { love: 1800, shy: 2000, twirl: 1100, gift: 1900, duck: 1500, snuggle: 1800, dream: 2600 };
/** The reactions that suit how he is. Anywhere else he's on his feet. */
const SUITED: Partial<Record<Act, Reaction[]>> = { sit: ['love', 'shy', 'gift'], peek: ['duck', 'love'], sleep: ['snuggle', 'dream'] };
const ON_FEET: Reaction[] = ['love', 'shy', 'twirl', 'gift'];

/** He sleeps from 11 at night until 7 in the morning, going by the PC's clock. */
export function isNight(now: Date): boolean {
  const hour = now.getHours();
  return hour >= 23 || hour < 7;
}

/** He gets tired from 8 in the evening. */
const isEvening = (now: Date) => now.getHours() >= 20;

/** The party hat is for the day Aether began, 24 December 2026, and for New Year. */
export function wearsHat(now: Date): boolean {
  const [month, day] = [now.getMonth() + 1, now.getDate()];
  return (month === 12 && (day === 24 || day === 31)) || (month === 1 && day === 1);
}

/** What he does as Home opens: a wave, unless he's asleep. */
export function firstMoment(now: Date): Moment {
  return isNight(now) ? { act: 'sleep', at: 1, left: false, lasts: 60 * SECOND, runs: 0 } : { act: 'wave', at: 1, left: false, lasts: 2.6 * SECOND, runs: 0 };
}

/**
 * What he does next. By day he runs once to three times, then has a break for 12 to 30 seconds. In the evening he runs once and rests for longer.
 * `room` is how far he can run, in pixels. With too little he stays where he is. `random` gives a number from 0 up to 1.
 */
export function nextMoment(before: Moment, now: Date, room: number, random: () => number = Math.random): Moment {
  const { act, at, left, runs } = before;
  // Carries on with what he was doing before the pointer came, unless it's bedtime or time to get up.
  if (before.then && isNight(now) === (before.then.act === 'sleep')) return before.then;
  if (isNight(now)) return { act: 'sleep', at, left: false, lasts: 60 * SECOND, runs: 0 };
  const evening = isEvening(now);
  const canRun = room >= 120;
  const rest = (): Moment => {
    const choices = BREAKS.filter((one) => canRun || one !== 'peek');
    const chosen = choices[Math.floor(random() * choices.length)]!;
    // Playing and looking about are livelier, so they don't go on for as long.
    const long = chosen === 'sit' || chosen === 'peek';
    return { act: chosen, at, left: long ? false : left, lasts: (long ? 12 + random() * 18 : 5 + random() * 4) * (evening ? 2 : 1) * SECOND, runs: 0 };
  };
  if (!canRun) return BREAKS.includes(act) && random() < 0.4 ? { act: 'hop', at, left, lasts: 0.9 * SECOND, runs: 0 } : rest();
  if (act === 'run') {
    if (runs >= (evening ? 1 : 3) || random() < 0.35) return rest();
    if (random() < 0.3) return { act: 'hop', at, left, lasts: 0.9 * SECOND, runs };
  }
  // Always at least a third of the way, so that he never only shuffles.
  const step = 1 / 3 + random() * (2 / 3);
  const ways = [at - step, at + step].filter((to) => to >= 0 && to <= 1);
  const to = ways.length ? ways[Math.floor(random() * ways.length)]! : at < 0.5 ? 1 : 0;
  return { act: 'run', at: to, left: to < at, lasts: Math.max(500, (Math.abs(to - at) * room * SECOND) / SPEED), runs: runs + 1 };
}

/** `before`, but stopped where he really is, which is part of the way along if he's running. */
const stopped = ({ at, left, runs }: Moment, place: number, room: number): Omit<Moment, 'act' | 'lasts'> => ({ at: room ? place : at, left, runs });

/** What he does when he's clicked. At night he only looks up for a moment. `place` is where along his edge he is now. */
export function poked(before: Moment, now: Date, place = before.at, room = 0): Moment {
  return { ...stopped(before, place, room), ...(isNight(now) ? { act: 'wake', lasts: 2.4 * SECOND } : { act: 'hop', lasts: 0.9 * SECOND }) };
}

/**
 * What he does when the pointer rests on him, or nothing if he's in the middle of something short. He never does the `last` one again
 * straight away. Afterwards he goes back to his break, or runs the rest of the way.
 */
export function noticed(before: Moment, place: number, room: number, last?: Reaction, random: () => number = Math.random): Moment | undefined {
  const { act, at, left } = before;
  if (before.reaction || act === 'hop' || act === 'wake' || act === 'wave') return undefined;
  const choices = (SUITED[act] ?? ON_FEET).filter((one) => one !== last);
  const reaction = choices[Math.floor(random() * choices.length)]!;
  const then: Moment = act === 'run' ? { ...before, lasts: Math.max(300, (Math.abs(at - place) * room * SECOND) / SPEED) } : { ...before, lasts: Math.min(before.lasts, 8 * SECOND) };
  return { ...stopped(before, place, room), act: SUITED[act] ? act : 'stand', left: act === 'sit' || act === 'peek' ? false : left, lasts: REACTIONS[reaction], reaction, then };
}

/** How he is shown when he has to keep still: with animations off, or while a game is open. */
export function stillMoment(now: Date, room: number): Moment {
  return { act: isNight(now) ? 'sleep' : room >= 120 ? 'peek' : 'sit', at: 1, left: false, lasts: 0, runs: 0 };
}
