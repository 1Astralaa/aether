import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { POPUP_TIME } from '../src/renderer/lib/popup';

it('lets each pop-up finish leaving before the next one', () => {
  const css = readFileSync('src/renderer/styles/app.css', 'utf8');
  expect(css).toContain(`animation: popup ${POPUP_TIME / 1000}s both;`);
});
