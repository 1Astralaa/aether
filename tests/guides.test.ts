import { expect, it } from 'vitest';
import { guideLine, guidesEmpty, hasGuides } from '../src/renderer/lib/guides';
import type { GuideCard, GuideList, LibraryGame } from '../src/shared/home';

const guide = (over: Partial<GuideCard>): GuideCard => ({ id: '1', title: 'Every harbour', summary: null, author: 'Wren', picture: null, liked: 94, updated: new Date(2026, 11, 3).toISOString(), ...over });
const list = (over: Partial<GuideList>): GuideList => ({ guides: [], problem: null, connect: false, ...over });
const NOW = new Date(2026, 11, 24, 12);

it('says who wrote a guide, when and what people thought', () => {
  expect(guideLine(guide({}), NOW)).toBe('By Wren. Updated 3 December. 94% liked it.');
  expect(guideLine(guide({ author: null, liked: 0 }), NOW)).toBe('Updated 3 December. 0% liked it.');
  expect(guideLine(guide({ author: null, liked: null, updated: null }), NOW)).toBe('');
});

it('says why there are no guides', () => {
  expect(guidesEmpty(null, '', 'Saltwind')).toContain('Asking');
  expect(guidesEmpty(list({ guides: [guide({})] }), '', 'Saltwind')).toBeNull();
  expect(guidesEmpty(list({ connect: true }), '', 'Saltwind')).toContain('Settings');
  expect(guidesEmpty(list({ problem: 'Offline.' }), '', 'Saltwind')).toBe('Offline.');
  expect(guidesEmpty(list({}), 'gulls', 'Saltwind')).toContain('“gulls”');
  expect(guidesEmpty(list({}), '', 'Saltwind')).toContain('Saltwind yet');
});

it('only offers them for games that are on Steam', () => {
  const game = (over: Partial<LibraryGame>) => ({ kind: 'game', stores: ['steam'], ...over }) as LibraryGame;
  expect([game({}), game({ stores: ['epic', 'steam'] }), game({ stores: ['epic'] }), game({ kind: 'app' })].map(hasGuides)).toEqual([true, true, false, false]);
});
