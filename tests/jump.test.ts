import { expect, it } from 'vitest';
import { jumpKey, jumpTo } from '../src/renderer/lib/jump';
import { shortcutColumns } from '../src/renderer/lib/shortcuts';

const NAMES = ['7 Days', 'Élan', 'Marrow', 'Moth', 'Saltwind'];
const press = (key: string, over = {}) => jumpKey({ key, ctrlKey: false, altKey: false, metaKey: false, defaultPrevented: false, target: null, ...over });

it('goes to the next game with that letter, then round to the first', () => {
  expect([jumpTo('m', NAMES, -1), jumpTo('M', NAMES, 2), jumpTo('m', NAMES, 3)]).toEqual([2, 3, 2]);
  expect([jumpTo('e', NAMES, 4), jumpTo('7', NAMES, 4), jumpTo('x', NAMES, 0)]).toEqual([1, 0, null]);
});

it('leaves every other key alone', () => {
  expect([press('m'), press('M'), press('7'), press('é')]).toEqual(['m', 'M', '7', 'é']);
  for (const key of ['Enter', ' ', 'Tab', 'ArrowDown', '/', 'F5']) expect(press(key)).toBeNull();
  for (const held of ['ctrlKey', 'altKey', 'metaKey', 'defaultPrevented']) expect(press('m', { [held]: true })).toBeNull();
});

it('is on the Shortcuts page', () => {
  expect(shortcutColumns(undefined).flat().flatMap(({ rows }) => rows).some(({ does }) => does.startsWith('Jump to a letter'))).toBe(true);
});
