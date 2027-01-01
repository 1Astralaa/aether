/** The red, green and blue in a colour such as "#1b2559", from 0 to 255. */
const parts = (colour: string) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)) as [number, number, number];

/** How bright a colour looks, from 0 to 1. */
function brightness(colour: string): number {
  const [r, g, b] = parts(colour).map((part) => part / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How different two colours are in brightness, from 1 to 21. Words need at least 4.5 to be easy to read. */
export function contrast(one: string, two: string): number {
  const [dim, bright] = [brightness(one), brightness(two)].toSorted((a, b) => a - b) as [number, number];
  return (bright + 0.05) / (dim + 0.05);
}

/** Whether words in this colour are brighter than what is behind them. The same as in src-tauri/core/src/themes.rs. */
export const isDark = (behind: string, words: string) => brightness(words) >= brightness(behind);

/** Part of the way from one colour to another. 0 is the first and 1 is the second. */
export function mix(from: string, to: string, share: number): string {
  const [one, two] = [parts(from), parts(to)];
  return `#${one.map((part, at) => Math.round(part + (two[at]! - part) * share).toString(16).padStart(2, '0')).join('')}`;
}

/** A colour by how light it is, from 0 to 1, how strong it is, from 0 to about 0.3, and its place on the colour wheel, in degrees. This is OKLCH, where the same lightness looks as light for every colour. */
export interface Shade {
  light: number;
  strong: number;
  hue: number;
}

const toLinear = (part: number) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
const fromLinear = (part: number) => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055);

/** The red, green and blue are from 0 to 255. */
export function shadeOf(red: number, green: number, blue: number): Shade {
  const [r, g, b] = [red, green, blue].map((part) => toLinear(part / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const yellow = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { light: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, strong: Math.hypot(a, yellow), hue: ((Math.atan2(yellow, a) * 180) / Math.PI + 360) % 360 };
}

export const shadeFrom = (colour: string) => shadeOf(...parts(colour));

/** The colour as "#1b2559". If a screen can't show one this strong, it's made weaker, so it stays as light and the same hue. */
export function colourOf({ light, strong, hue }: Shade): string {
  const angle = (hue * Math.PI) / 180;
  for (let left = strong; ; left -= 0.004) {
    const [a, b] = [Math.max(0, left) * Math.cos(angle), Math.max(0, left) * Math.sin(angle)];
    const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const found = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (left > 0 && found.some((part) => part < -0.0005 || part > 1.0005)) continue;
    return `#${found.map((part) => Math.round(fromLinear(Math.min(1, Math.max(0, part))) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
}
