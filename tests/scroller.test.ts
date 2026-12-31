import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('keeps everything on a page inside the part that scrolls', () => {
  const css = readFileSync('src/renderer/styles/app.css', 'utf8');
  const ruleFor = (name: string) => new RegExp(`^\\.${name} \\{(.*?)^\\}`, 'ms').exec(css)![1];
  expect(ruleFor('app')).toContain('overflow: clip;');
  const rule = ruleFor('scroller');
  // Without the first, the Wishlist could push the whole window up. Without the second, stars in the Library changed as Nimbus moved.
  expect(rule).toContain('position: relative;');
  expect(rule).toContain('isolation: isolate;');
});

it('never makes the page wider as Nimbus moves', () => {
  const css = readFileSync('src/renderer/styles/app.css', 'utf8');
  expect(css).toMatch(/^\.critter \{ [^}]*contain: layout;/m);
});
