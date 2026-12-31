import type { DownloadStatus } from '../../shared/home';
import type { Act } from './mascot';

/** How a download is going, or that a game is open. */
export type RideStatus = DownloadStatus | 'playing';

/** What Nimbus is doing on the bar of a download, or of the game that is open. */
export interface Ride {
  status: RideStatus;
  /** `catch` is catching a star, which only happens here. */
  act: Act | 'catch';
  /** Whether he moves while he does it. A download can take hours, so most of the time he doesn't. */
  moves: boolean;
  /** How long until he does something else, in milliseconds. */
  lasts: number;
  /** How much was done when he last caught a star: whole per cent of a download, or achievements in a game. */
  caught: number;
}

const SECOND = 1000;

/** How long each thing goes on for: a whole number of turns of its animation in app.css, so that it ends where it began. */
const TIMES = { catch: 3.4, wave: 2.6, look: 2.8, sit: 3.6, star: 3, sleep: 8.8 };

/** How he waits between one thing and the next. */
const RESTS: Record<RideStatus, Act> = { playing: 'sit', downloading: 'sit', preparing: 'look', installing: 'look', waiting: 'sit', stopped: 'look', paused: 'sleep' };

const MOVING: DownloadStatus[] = ['downloading', 'preparing', 'installing'];

/** Whether a store is getting on with a download, rather than leaving it for later. */
export const isMoving = (status: RideStatus) => MOVING.some((one) => one === status);

/** How he is as a download or a game starts, or as a download is paused or carries on. */
export function startRide(status: RideStatus, done: number): Ride {
  return { status, act: RESTS[status], moves: false, lasts: 1.5 * SECOND, caught: done };
}

/**
 * What he does next. He does one thing for a few seconds, then keeps still for longer.
 * While a game downloads he catches a star when there is at least another 1%, and while one is open, for a new achievement. `random` gives a number from 0 up to 1.
 */
export function nextRide(before: Ride, done: number, random: () => number = Math.random): Ride {
  const { status, caught } = before;
  const active = isMoving(status);
  if (before.moves) return { ...before, act: RESTS[status], moves: false, lasts: (active ? 6 + random() * 6 : 20 + random() * 20) * SECOND };
  const now = (act: keyof typeof TIMES): Ride => ({ ...before, act, moves: true, lasts: TIMES[act] * SECOND });
  switch (status) {
    case 'downloading':
    case 'playing':
      // A game can start again from less, such as after a repair.
      if (done !== caught) return { ...now('catch'), caught: done };
      return now((['sit', 'look', 'wave'] as const)[Math.floor(random() * 3)]!);
    case 'installing':
      return now('star');
    case 'paused':
      return now('sleep');
    case 'waiting':
      return now('sit');
    default:
      return now('look');
  }
}
