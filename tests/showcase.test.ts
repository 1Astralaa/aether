import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VERSIONS, type Version } from '../src/renderer/lib/changelog';
import { INSET, isNewer, MOST_FEATURES, MOST_LINES, NIMBUS, replayOf, showcaseSince, spotFor } from '../src/renderer/lib/showcase';

const version = (number: number, more: Partial<Version> = {}): Version => ({ version: `v1.${number}`, name: `Name ${number}`, date: '2027-01-01', summary: `Summary ${number}`, changes: { new: [`New ${number}`], improved: [`Improved ${number}`] }, screenshot: { src: '', caption: '' }, ...more });
const tour = (...titles: string[]) => ({ tour: titles.map((title) => ({ title, say: 'Press it.' })) });
const titles = (steps: { title: string }[] | null) => steps?.map(({ title }) => title);

it('knows which version is newer', () => {
  expect(isNewer('v0.47', 'v0.9')).toBe(true);
  expect(isNewer('v0.47.1', 'v0.47')).toBe(true);
  expect(isNewer('v1.0', 'v0.47.3')).toBe(true);
  expect(isNewer('v0.47', 'v0.47.0')).toBe(false);
  expect(isNewer('v0.46.2', 'v0.47')).toBe(false);
});

describe('after an update', () => {
  it('says nothing if there is nothing newer', () => {
    expect(showcaseSince('v1.2.0', [version(1), version(2)])).toBeNull();
    expect(showcaseSince('v1.3', [version(1), version(2)])).toBeNull();
  });

  it('introduces Nimbus, shows each new feature, then lists what is smaller', () => {
    const steps = showcaseSince('v1.1', [version(1), version(2, tour('First', 'Second'))])!;
    expect(titles(steps)).toEqual(['Hi, I’m Nimbus!', 'First', 'Second', 'Also new']);
    expect(steps[0]!.say).toContain('v1.2, Name 2');
    expect(steps.at(-1)!.lines).toEqual([{ kind: 'improved', text: 'Improved 2' }]);
  });

  it('only lists what changed for a small one', () => {
    const fixes = [{ version: 'v1.1.1', date: '2027-01-01', kind: 'fixed' as const, summary: 'Mended' }];
    const steps = showcaseSince('v1.1', [version(1, { ...tour('Old'), fixes })])!;
    expect(titles(steps)).toEqual(['Hi, I’m Nimbus!', 'Here’s what changed']);
    expect(steps[1]).toMatchObject({ lines: [{ kind: 'fixed', text: 'Mended' }], more: 0 });
  });

  it('covers every update that was missed, ending with the newest, without going on for long', () => {
    const steps = showcaseSince('v1.0', [version(1, tour('A1', 'A2')), version(2), version(3, tour('C1', 'C2'))])!;
    expect(titles(steps)).toEqual(['Hi, I’m Nimbus!', 'A1', 'C1', 'C2', 'Also new']);
    expect(steps.at(-1)!.lines).toEqual([{ kind: 'improved', text: 'Improved 3' }, { kind: 'new', text: 'Summary 2' }]);

    const many = showcaseSince('v1.0', Array.from({ length: 20 }, (_, index) => version(index + 1, tour(`T${index + 1}`))))!;
    expect(many).toHaveLength(MOST_FEATURES + 2);
    expect(many[1]!.title).toBe('T16');
    expect(many[MOST_FEATURES]!.title).toBe('T20');
    expect(many.at(-1)).toMatchObject({ more: 1 + 15 - MOST_LINES });
    expect(many.at(-1)!.lines).toHaveLength(MOST_LINES);
  });
});

it('shows one version again from the start', () => {
  expect(titles(replayOf(version(2, tour('First'))))).toEqual(['Hi, I’m Nimbus!', 'First', 'Also new']);
  expect(titles(replayOf(version(2)))).toEqual(['Hi, I’m Nimbus!', 'Here’s what changed']);
});

describe('every update', () => {
  const code = readdirSync('src/renderer', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx')).map((file) => readFileSync(`src/renderer/${file}`, 'utf8')).join('\n');

  it('has something for Nimbus to show if it has something new', () => {
    for (const { version, changes, tour } of VERSIONS) if (changes.new && !isNewer('v0.47', version)) expect(tour, `${version} needs a tour in lib/changelog.ts`).toBeDefined();
  });

  it('points at things that are there, in few words', () => {
    for (const { version, tour } of VERSIONS) {
      if (!tour) continue;
      expect(tour.length, version).toBeGreaterThan(0);
      expect(tour.length, version).toBeLessThanOrEqual(3);
      for (const { title, say, page, settings, point } of tour) {
        expect(title.length, title).toBeLessThanOrEqual(40);
        expect(say.length, title).toBeLessThanOrEqual(180);
        if (settings) expect(page, title).toBe('settings');
        if (point) expect(code, `Nothing has data-show="${point}"`).toContain(`data-show="${point}"`);
      }
    }
  });
});

describe('where the card goes', () => {
  const card = { width: 420, height: 200 };
  const room = { width: 1280, height: 800 };
  const standsAt = ({ x, at }: { x: number; at: number }) => x + INSET + at * (card.width - 2 * INSET);

  it('goes under what Nimbus points at, or over it near the bottom, with Nimbus in line with it', () => {
    const high = { x: 600, y: 100, width: 100, height: 40 };
    const under = spotFor(high, card, room, true);
    expect(under.y - NIMBUS).toBeGreaterThan(high.y + high.height);
    expect(standsAt(under)).toBeCloseTo(650);
    const low = { x: 600, y: 700, width: 100, height: 40 };
    expect(spotFor(low, card, room, true).y + card.height).toBeLessThan(low.y);
  });

  it('stays inside the window', () => {
    for (const x of [0, 1240]) {
      const spot = spotFor({ x, y: 10, width: 40, height: 40 }, card, room, true);
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.x + card.width).toBeLessThanOrEqual(room.width);
      expect(spot.at).toBeGreaterThanOrEqual(0);
      expect(spot.at).toBeLessThanOrEqual(1);
    }
    const tiny = spotFor(null, card, { width: 300, height: 150 }, false);
    expect(tiny).toMatchObject({ x: 0, y: 0 });
  });

  it('is in the middle to say hello, and in the corner when what it points at has gone', () => {
    expect(spotFor(null, card, room, false).x).toBe(430);
    expect(spotFor(null, card, room, true)).toMatchObject({ x: 836, y: 576 });
    expect(spotFor({ x: 0, y: 0, width: 1280, height: 800 }, card, room, true)).toMatchObject({ x: 836, y: 576 });
  });
});
