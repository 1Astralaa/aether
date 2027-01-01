import type { CSSProperties } from 'react';
import { contrast, mix } from '../../shared/colours';
import { ownTheme, type OwnColours } from '../../shared/themes';

/** What the owner can choose, in the order they are asked. */
export const COLOUR_NAMES: Record<keyof OwnColours, { name: string; note: string }> = {
  bg: { name: 'Background', note: 'Behind everything' },
  panel: { name: 'Panels', note: 'Buttons and boxes' },
  ink: { name: 'Text', note: 'Names and headings' },
  mute: { name: 'Quiet text', note: 'Notes, like this one' },
  pri: { name: 'Highlight', note: 'Main buttons, and what’s chosen' },
};

export const COLOURS = Object.keys(COLOUR_NAMES) as (keyof OwnColours)[];

/** What words need to be easy to read. */
const READABLE = 4.5;
/** What a shape needs to stand out. */
const VISIBLE = 3;
/** With less than this the words almost disappear, and the owner couldn't find their way back. */
const LOST = 2;

const WHITE = '#ffffff';
const BLACK = '#000000';

/** Black or white, whichever is easier to read on this. One of them always is. */
const wordsOn = (colour: string) => (contrast(colour, WHITE) >= contrast(colour, BLACK) ? WHITE : BLACK);

/** What puts these colours on an element, with the two that are worked out from them. */
export function paint({ bg, panel, ink, mute, pri }: OwnColours): CSSProperties {
  const words = contrast(pri, bg) >= READABLE ? bg : wordsOn(pri);
  return { '--bg': bg, '--panel': panel, '--ink': ink, '--mute': mute, '--pri': pri, '--onpri': words, '--line': mix(panel, ink, 0.1) } as CSSProperties;
}

/** What puts a theme on an element. The owner's own has its colours on the element itself, and the rest in themes.css. */
export function dressIn({ id, own }: { id: string; own?: OwnColours }): { 'data-theme': string; style?: CSSProperties } {
  if (!own) return { 'data-theme': id };
  return { 'data-theme': `own-${ownTheme(own).kind}`, style: paint(own) };
}

/** The browser's way of writing a colour, such as "rgb(27, 37, 89)", as "#1b2559". */
export const fromComputed = (colour: string) => `#${colour.match(/\d+/g)!.slice(0, 3).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;

/** The colours of one of Aether's themes, as somewhere to start from. */
export function coloursOf(theme: string): OwnColours {
  const sample = document.body.appendChild(document.createElement('div'));
  sample.dataset.theme = theme;
  const found = getComputedStyle(sample);
  // Asked for as a real colour, because building Aether shortens some in themes.css, such as "#ffffff" to "#fff".
  const colours = Object.fromEntries(
    COLOURS.map((part) => {
      sample.style.color = `var(--${part})`;
      return [part, fromComputed(found.color)];
    }),
  ) as unknown as OwnColours;
  sample.remove();
  return colours;
}

/** Everything that would be hard to see, in words to show the owner. */
export function warnings({ bg, panel, ink, mute, pri }: OwnColours): string[] {
  const hard = (words: string) => [...(contrast(words, bg) < READABLE ? ['the background'] : []), ...(contrast(words, panel) < READABLE ? ['panels'] : [])].join(' and ');
  return [
    ...(hard(ink) ? [`Text would be hard to read on ${hard(ink)}.`] : []),
    ...(hard(mute) ? [`Quiet text would be hard to read on ${hard(mute)}.`] : []),
    ...(contrast(pri, bg) < VISIBLE ? ['Main buttons would be hard to tell from the background.'] : []),
  ];
}

/** Whether the text would be so faint that the owner couldn't read Aether well enough to change it back. */
export const isLost = ({ bg, panel, ink }: OwnColours) => Math.min(contrast(ink, bg), contrast(ink, panel)) < LOST;

/** The nearest colour to this one that stands out enough from each of the others, or the one that comes closest. */
function standOut(colour: string, behind: string[], least: number): string {
  const worst = (one: string) => Math.min(...behind.map((other) => contrast(one, other)));
  for (let share = 0; share <= 1; share += 0.02) {
    const found = [WHITE, BLACK].map((end) => mix(colour, end, share)).find((one) => worst(one) >= least);
    if (found) return found;
  }
  return [WHITE, BLACK].toSorted((a, b) => worst(b) - worst(a))[0]!;
}

/** The same theme with its text and highlight changed as little as it takes to be easy to read. The panels move only if nothing else would do. */
export function readable(own: OwnColours): OwnColours {
  const pri = standOut(own.pri, [own.bg], VISIBLE);
  for (let share = 0; share <= 1; share += 0.1) {
    const panel = mix(own.panel, own.bg, share);
    const fixed = { ...own, panel, ink: standOut(own.ink, [own.bg, panel], READABLE), mute: standOut(own.mute, [own.bg, panel], READABLE), pri };
    if (!warnings(fixed).length) return fixed;
  }
  return own;
}
