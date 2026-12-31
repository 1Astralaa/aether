import { describe, expect, it } from 'vitest';
import { isMoving, nextRide, startRide, type Ride, type RideStatus } from '../src/renderer/lib/riding';

/** What he does over a long time, from a fixed set of made-up numbers. `grows` is how much is done after each thing. */
function watch(status: RideStatus, grows = 0, count = 200): Ride[] {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const all = [startRide(status, 10)];
  while (all.length < count) all.push(nextRide(all.at(-1)!, Math.floor(10 + all.length * grows), random));
  return all;
}
const doing = (rides: Ride[]) => new Set(rides.filter(({ moves }) => moves).map(({ act }) => act));

it('catches a star only when more has been downloaded', () => {
  expect(doing(watch('downloading'))).toEqual(new Set(['sit', 'look', 'wave']));
  expect(doing(watch('downloading', 1))).toEqual(new Set(['catch']));
  const caught = nextRide(startRide('downloading', 10), 11);
  expect(caught).toMatchObject({ act: 'catch', caught: 11 });
  expect(nextRide(nextRide(caught, 11), 11).act).not.toBe('catch');
});

it('catches one for a new achievement while a game is open', () => {
  expect(doing(watch('playing'))).toEqual(new Set(['sit', 'look', 'wave']));
  expect(nextRide(startRide('playing', 3), 4)).toMatchObject({ act: 'catch', caught: 4 });
});

it('catches one again if a download starts over', () => expect(nextRide(startRide('downloading', 60), 0)).toMatchObject({ act: 'catch', caught: 0 }));

describe.each<RideStatus>(['playing', 'downloading', 'preparing', 'installing', 'waiting', 'stopped', 'paused'])('while it is %s', (status) => {
  const rides = watch(status, 0.3);

  it('keeps still after everything he does', () => rides.slice(1).forEach((ride, index) => expect(ride.moves).toBe(!rides[index]!.moves)));

  it('keeps still for most of the time', () => {
    const time = (some: Ride[]) => some.reduce((sum, { lasts }) => sum + lasts, 0);
    expect(time(rides.filter(({ moves }) => moves)) / time(rides)).toBeLessThan(isMoving(status) ? 0.4 : 0.25);
  });
});

it('sleeps while a download is paused, and never catches or plays with a star unless one is moving', () => {
  expect(new Set(watch('paused', 1).map(({ act }) => act))).toEqual(new Set(['sleep']));
  expect(doing(watch('waiting', 1))).toEqual(new Set(['sit']));
  expect(doing(watch('stopped', 1))).toEqual(new Set(['look']));
  expect(doing(watch('installing', 1))).toEqual(new Set(['star']));
});
