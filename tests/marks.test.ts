import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { MARK_COLOURS, MARK_ICONS } from '../src/shared/home';

const css = readFileSync('src/renderer/styles/themes.css', 'utf8');

const light = (hex: string) => {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [light(a), light(b)].toSorted((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

it('can be seen in every theme, on the page and on a button', () => {
  // The owner's own theme isn't here, because its background is whatever they choose.
  const themes = css.split('\n').filter((line) => /^\[data-theme="(?!own-)/.test(line));
  expect(themes.length).toBeGreaterThanOrEqual(12);
  for (const colour of MARK_COLOURS) {
    const [, onLight, onDark] = css.match(new RegExp(`--mark-${colour}: light-dark\\((#\\w{6}), (#\\w{6})\\)`))!;
    for (const theme of themes) {
      const mark = theme.includes('color-scheme: dark') ? onDark! : onLight!;
      for (const behind of ['bg', 'panel']) expect(contrast(mark, theme.match(new RegExp(`--${behind}: (#\\w{6})`))![1]!), `${colour} on ${theme.slice(0, 40)} ${behind}`).toBeGreaterThanOrEqual(3);
    }
  }
});

it('offers the colours and pictures the engine can save', () => {
  const engine = readFileSync('src-tauri/core/src/shared.rs', 'utf8');
  const saved = (name: string) => engine.match(new RegExp(`pub enum ${name} \\{([^}]*)\\}`))![1]!.match(/\w+/g)!.map((one) => one.toLowerCase());
  expect([saved('MarkColour'), saved('MarkIcon')]).toEqual([[...MARK_COLOURS], [...MARK_ICONS]]);
});
