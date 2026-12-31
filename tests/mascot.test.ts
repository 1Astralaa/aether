import { describe, expect, it } from 'vitest';
import { firstMoment, isNight, nextMoment, noticed, poked, stillMoment, wearsHat, type Moment } from '../src/renderer/lib/mascot';

const at = (hour: number, minute = 0) => new Date(2026, 11, 30, hour, minute);
const run: Moment = { act: 'run', at: 0.5, left: false, lasts: 1000, runs: 1 };
/** Gives these numbers in turn, over and over. */
const numbers = (...all: number[]) => {
  let next = 0;
  return () => all[next++ % all.length]!;
};
const ROOM = 500;

/** What he does over a long time, from a fixed set of made-up numbers. */
function watch(now: Date, room: number, count = 400): Moment[] {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const all = [firstMoment(now)];
  while (all.length < count) all.push(nextMoment(all.at(-1)!, now, room, random));
  return all;
}

it('sleeps from 11 at night until 7 in the morning', () => {
  expect([at(22, 59), at(23), at(2), at(6, 59), at(7)].map(isNight)).toEqual([false, true, true, true, false]);
  expect(firstMoment(at(2)).act).toBe('sleep');
  expect(nextMoment(run, at(23), ROOM).act).toBe('sleep');
  expect(new Set(watch(at(3), ROOM).map(({ act }) => act))).toEqual(new Set(['sleep']));
});

it('gets up in the morning', () => {
  expect(nextMoment({ ...firstMoment(at(3)) }, at(7), ROOM, numbers(0.5)).act).toBe('run');
});

describe('by day', () => {
  const day = watch(at(14), ROOM);

  it('waves, then does everything else', () => {
    expect(day[0]!.act).toBe('wave');
    expect(new Set(day.map(({ act }) => act))).toEqual(new Set(['wave', 'run', 'hop', 'look', 'star', 'sit', 'peek', 'dance', 'stand', 'sleep']));
  });

  it('never runs off the edge, only shuffles, or runs backwards', () => {
    day.slice(1).forEach((moment, index) => {
      const from = day[index]!.at;
      expect(moment.at).toBeGreaterThanOrEqual(0);
      expect(moment.at).toBeLessThanOrEqual(1);
      if (moment.act !== 'run') return expect(moment.at).toBe(from);
      expect(Math.abs(moment.at - from)).toBeGreaterThan(0.33);
      expect(moment.left).toBe(moment.at < from);
    });
  });

  it('has a break after two runs at most', () => expect(Math.max(...day.map(({ runs }) => runs))).toBe(2));

  it('has every kind of break before he has one again', () => {
    const breaks = day.map(({ act }) => act).filter((act) => !['wave', 'run', 'hop'].includes(act));
    for (let index = 0; index + 7 <= breaks.length; index += 7) expect(new Set(breaks.slice(index, index + 7)).size).toBeGreaterThanOrEqual(6);
    breaks.slice(1).forEach((act, index) => expect(act).not.toBe(breaks[index]));
  });

  it('carries on from where he was when Home opens again soon', () => {
    const left: Moment = { ...run, at: 0.3, had: ['sit'] };
    const back = firstMoment(at(14), { moment: left, away: 5000 }, ROOM, () => 0);
    expect(back).toMatchObject({ act: 'peek', at: 0.3 });
    expect(firstMoment(at(14), { moment: left, away: 3_600_000 }, ROOM).act).toBe('wave');
    expect(firstMoment(at(2), { moment: left, away: 5000 }, ROOM).act).toBe('sleep');
  });

  it('gets up from a nap', () => expect(nextMoment({ ...run, act: 'sleep' }, at(14), ROOM, () => 0.9).act).toBe('run'));
});

it('rests more in the evening', () => {
  const resting = (hour: number) => {
    const all = watch(at(hour), ROOM);
    const time = (some: Moment[]) => some.reduce((sum, { lasts }) => sum + lasts, 0);
    return time(all.filter(({ act }) => act === 'sit' || act === 'peek')) / time(all);
  };
  expect(resting(21)).toBeGreaterThan(resting(14));
});

it('stays where he is without room to run', () => {
  const all = watch(at(14), 0);
  expect(all.some(({ act }) => act === 'run' || act === 'peek')).toBe(false);
  expect(new Set(all.map((moment) => moment.at)).size).toBe(1);
});

it('hops when clicked, but only looks up at night', () => {
  expect(poked(run, at(14)).act).toBe('hop');
  expect(poked(firstMoment(at(2)), at(2)).act).toBe('wake');
});

describe('when the pointer rests on him', () => {
  const sit: Moment = { act: 'sit', at: 0.4, left: false, lasts: 20_000, runs: 0 };

  it('does something that suits how he is', () => {
    const all = (before: Moment) => new Set([0, 0.3, 0.6, 0.9].map((number) => noticed(before, before.at, ROOM, undefined, () => number)!.reaction));
    expect(all(sit)).toEqual(new Set(['love', 'shy', 'gift']));
    expect(all({ ...sit, act: 'peek' })).toEqual(new Set(['duck', 'love']));
    expect(all({ ...sit, act: 'look' })).toEqual(new Set(['love', 'shy', 'twirl', 'gift']));
    expect(all(firstMoment(at(2)))).toEqual(new Set(['snuggle', 'dream']));
    expect(noticed(firstMoment(at(2)), 1, ROOM)!.act).toBe('sleep');
  });

  it('never does the same thing twice in a row', () => {
    for (const number of [0, 0.3, 0.6, 0.9]) expect(noticed(sit, 0.4, ROOM, 'love', () => number)!.reaction).not.toBe('love');
  });

  it('stops where he is in a run, then runs the rest of the way', () => {
    const stop = noticed({ ...run, at: 1 }, 0.5, 380, undefined, () => 0)!;
    expect(stop).toMatchObject({ act: 'stand', at: 0.5 });
    expect(nextMoment(stop, at(14), 380)).toMatchObject({ act: 'run', at: 1, lasts: 1000 });
    expect(poked({ ...run, at: 1 }, at(14), 0.5, 380).at).toBe(0.5);
  });

  it('goes back to his break, but goes to bed on time', () => {
    const stop = noticed(sit, 0.4, ROOM)!;
    expect(nextMoment(stop, at(14), ROOM)).toMatchObject({ act: 'sit', at: 0.4 });
    expect(nextMoment(stop, at(23), ROOM).act).toBe('sleep');
  });

  it('isn’t interrupted in the middle of something short', () => {
    for (const act of ['hop', 'wave', 'wake'] as const) expect(noticed({ ...run, act }, 0.5, ROOM)).toBeUndefined();
    expect(noticed(noticed(sit, 0.4, ROOM)!, 0.4, ROOM)).toBeUndefined();
  });
});

it('keeps still in a pose that suits the time', () => {
  expect([stillMoment(at(14), ROOM), stillMoment(at(14), 0), stillMoment(at(2), ROOM)].map(({ act }) => act)).toEqual(['peek', 'sit', 'sleep']);
});

it('wears a hat on Aether’s birthday and at New Year', () => {
  expect([new Date(2027, 11, 24), new Date(2026, 11, 31), new Date(2027, 0, 1), new Date(2027, 0, 2), at(12)].map(wearsHat)).toEqual([true, true, true, false, false]);
});
