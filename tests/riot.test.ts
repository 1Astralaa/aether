import { expect, it } from 'vitest';
import { foundLine } from '../src/renderer/lib/library';
import { startItems } from '../src/renderer/lib/menu';
import { LIBRARY_IDS, STORE_IDS } from '../src/renderer/lib/store';
import type { LibraryGame, LibraryScan } from '../src/shared/home';

/** On Epic's list, but installed by the Riot Client. */
const both = { id: 'epic:abc', name: 'VALORANT', kind: 'game', stores: ['epic', 'riot'], installed: true, installedFrom: ['riot'] } as unknown as LibraryGame;

it('can filter the library by Riot, but never the Store', () => {
  expect(LIBRARY_IDS).toContain('riot');
  expect(STORE_IDS).not.toContain('riot');
});

it('counts a game on Epic and Riot once, and plays the installed one', () => {
  const scan: LibraryScan = { games: [both], storesChecked: LIBRARY_IDS, storesFound: ['epic', 'riot'], storesHidden: [], problems: [], scannedAt: '' };
  expect(foundLine(scan)).toBe('1 game from Riot');
  expect(startItems(both)).toEqual([{ label: 'Play' }]);
});
