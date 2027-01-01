import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findColours, inColours, type GameColours } from '../src/renderer/lib/game-colours';
import { warnings } from '../src/renderer/lib/own-theme';
import { colourOf, contrast, isDark, shadeFrom } from '../src/shared/colours';
import type { OwnColours } from '../src/shared/themes';

/** An invented picture: so many dots of each colour. */
const picture = (...dots: [colour: string, count: number][]) =>
  new Uint8ClampedArray(dots.flatMap(([colour, count]) => Array.from({ length: count }, () => [...[1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)), 255]).flat()));

const near = (one: number, two: number) => Math.abs(((one - two + 540) % 360) - 180);

/** Every theme in themes.css, with the seasonal ones. */
const themes = [...readFileSync('src/renderer/styles/themes.css', 'utf8').matchAll(/\[data-theme="([\w-]+)"\] \{ (--bg.*?) \}/g)].map(([, id, rules]) => ({
  id: id!,
  colours: Object.fromEntries(['bg', 'panel', 'ink', 'mute', 'pri'].map((part) => [part, rules!.match(new RegExp(`--${part}: (#\\w{6})`))![1]])) as unknown as OwnColours,
}));

describe('the colours in a game’s pictures', () => {
  it('turns a colour into a shade and back', () => {
    for (const colour of ['#1b2559', '#ffb27a', '#000000', '#ffffff', '#3ddc84', '#ff0000']) expect(colourOf(shadeFrom(colour))).toBe(colour);
  });
  it('makes a colour weaker when a screen can’t show it, and keeps its hue', () => {
    const found = shadeFrom(colourOf({ light: 0.3, strong: 0.4, hue: 200 }));
    expect(found.light).toBeCloseTo(0.3, 1);
    expect(near(found.hue, 200)).toBeLessThan(6);
  });
  it('finds the one that fills most of it, and a bright one that stands out', () => {
    const found = findColours([picture(['#0b3a5c', 800], ['#ff8a1f', 120], ['#101010', 400])])!;
    expect(near(found.main, shadeFrom('#0b3a5c').hue)).toBeLessThan(10);
    expect(near(found.accent, shadeFrom('#ff8a1f').hue)).toBeLessThan(10);
  });
  it('uses one colour for both when there is no other', () => {
    const found = findColours([picture(['#2e7d32', 500], ['#1b5e20', 500])])!;
    expect(found.accent).toBe(found.main);
  });
  it('looks at every picture together', () => {
    const found = findColours([picture(['#7b1fa2', 100]), picture(['#2e7d32', 900])])!;
    expect(near(found.main, shadeFrom('#2e7d32').hue)).toBeLessThan(10);
  });
  it('finds none in a grey picture, a see-through one or none at all', () => {
    expect(findColours([picture(['#222222', 500], ['#dddddd', 480], ['#ff0000', 20])])).toBeNull();
    expect(findColours([new Uint8ClampedArray(400)])).toBeNull();
    expect(findColours([])).toBeNull();
  });
});

describe('a theme in a game’s colours', () => {
  it('can be read in every theme, whatever the game’s colours', () => {
    expect(themes.length).toBe(22);
    for (const { id, colours } of themes) {
      for (let hue = 0; hue < 360; hue += 15) {
        for (const game of [{ main: hue, strength: 1, accent: (hue + 180) % 360 }, { main: hue, strength: 0.2, accent: hue }] satisfies GameColours[]) {
          const dressed = inColours(colours, game);
          expect(dressed, `${id} at ${hue}`).not.toBeNull();
          expect(warnings(dressed!), `${id} at ${hue}`).toEqual([]);
          expect(isDark(dressed!.bg, dressed!.ink)).toBe(isDark(colours.bg, colours.ink));
          // The top of the page fades from the theme's own background.
          expect(Math.min(contrast(dressed!.ink, colours.bg), contrast(dressed!.mute, colours.bg)), `${id} at ${hue}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
  it('takes the game’s hue, and keeps Black black', () => {
    const [dark, black] = ['dark', 'black'].map((id) => themes.find((theme) => theme.id === id)!.colours) as [OwnColours, OwnColours];
    const game = { main: 250, strength: 1, accent: 60 };
    expect(near(shadeFrom(inColours(dark, game)!.bg).hue, 250)).toBeLessThan(12);
    expect(near(shadeFrom(inColours(dark, game)!.pri).hue, 60)).toBeLessThan(12);
    expect(inColours(black, game)!.bg).toBe('#000000');
  });
  it('makes even the owner’s hardest theme readable, or leaves it alone', () => {
    const dressed = inColours({ bg: '#777777', panel: '#8a8a8a', ink: '#808080', mute: '#7f7f7f', pri: '#7a7a7a' }, { main: 20, strength: 1, accent: 200 });
    expect(dressed === null || warnings(dressed).length === 0).toBe(true);
  });
});
