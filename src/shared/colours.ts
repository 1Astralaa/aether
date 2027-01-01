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
