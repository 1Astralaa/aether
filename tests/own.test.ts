import { expect, it } from 'vitest';
import type { LibraryGame, LibraryScan, OwnFile, PlayDays } from '../src/shared/home';
import { foundLine } from '../src/renderer/lib/library';
import { startItems } from '../src/renderer/lib/menu';
import { copyName, coverPart, coverSource, coverToSend, fileName, firstScene, SCENES } from '../src/renderer/lib/own';
import { platforms, totals } from '../src/renderer/lib/profile';
import { daysNote, totalNote } from '../src/renderer/lib/timed';

const now = new Date(2027, 0, 20, 12);
const file: OwnFile = { file: 'D:\\Games\\Moth Lantern\\MothLantern.exe', name: 'Moth Lantern', kind: 'game', options: '', cover: 'aether-art:own', missing: false };
const added = (over: Partial<LibraryGame> = {}): LibraryGame => ({ id: 'own:1', name: 'Moth Lantern', kind: 'game', cover: null, hero: null, stores: ['own'], installed: true, installedFrom: ['own'], sizeBytes: null, minutesPlayed: 90, minutesTimed: 90, timedStores: ['own'], minutesTwoWeeks: 90, minutesThisWeek: null, lastPlayed: null, own: file, ...over });
const scan = (games: LibraryGame[]): LibraryScan => ({ games, storesChecked: ['steam'], storesFound: ['steam'], storesHidden: [], problems: [], scannedAt: '2027-01-20T12:00:00Z' });

it('names a file by the end of its path', () => {
  expect(fileName(file.file)).toBe('MothLantern.exe');
  expect(fileName('MothLantern.exe')).toBe('MothLantern.exe');
});

it('starts each file with a cover of its own, always the same one', () => {
  expect(firstScene(file.file)).toBe(firstScene(file.file));
  const names = Array.from({ length: 40 }, (_, at) => firstScene(`D:\\Games\\${at}\\game.exe`));
  expect(new Set(names).size).toBe(SCENES.length);
});

it('takes the widest part of the middle of a picture that fits a cover', () => {
  expect(coverPart(920, 430)).toEqual({ x: 0, y: 0, width: 920, height: 430 });
  expect(coverPart(1840, 2000)).toEqual({ x: 0, y: 570, width: 1840, height: 860 });
  expect(coverPart(2000, 430)).toEqual({ x: 540, y: 0, width: 920, height: 430 });
});

it('shows and sends the chosen cover', async () => {
  expect(coverSource({ kind: 'keep' }, file)).toBe('aether-art:own');
  expect(coverSource({ kind: 'plain' }, file)).toBeNull();
  expect(coverSource({ kind: 'scene', id: 'night' })).toMatch(/^data:image\/svg/);
  expect(coverSource({ kind: 'picture', picture: 'AAAA' })).toBe('data:image/webp;base64,AAAA');
  expect(await coverToSend({ kind: 'keep' })).toEqual({ kind: 'keep' });
  expect(await coverToSend({ kind: 'picture', picture: 'AAAA' })).toEqual({ kind: 'new', picture: 'AAAA' });
});

it('calls it a file where a store’s name would not make sense', () => {
  expect(copyName('own')).toBe('your file');
  expect(copyName('gog')).toBe('GOG');
  expect(startItems(added({ stores: ['steam', 'own'], installedFrom: ['steam', 'own'] })).map(({ label }) => label)).toEqual(['Play from Steam', 'Play from your file']);
  expect(totalNote(added({ stores: ['steam', 'own'], minutesPlayed: 210 }), [], null, now)).toBe('In total, from Steam, plus 1 h 30 min on your file timed by Aether');
});

it('never says that a file might have counted more', () => {
  const days: PlayDays = { history: [], times: { morning: 0, afternoon: 0, evening: 0, night: 0 }, minutes: 90, missedMinutes: 0, minutesTimed: 90, since: null, days: Array.from({ length: 14 }, (_, at) => ({ day: `2027-01-${String(at + 7).padStart(2, '0')}`, minutes: 0 })) };
  expect(daysNote(days, added(), false, now)).not.toContain('counted more');
  expect(daysNote(days, added({ timedStores: ['own', 'gog'] }), false, now)).toContain('GOG may have counted more');
});

it('counts added games in the profile, but not as found in a store', () => {
  const games = [added(), added({ id: 'own:2', kind: 'app', minutesPlayed: null, own: { ...file, kind: 'app' } }), added({ id: 'steam:1', stores: ['steam'], installedFrom: ['steam'], own: null })];
  expect(foundLine(scan(games))).toBe('1 game from Steam');
  expect(totals(games).games).toBe(2);
  expect(platforms([], scan(games))).toEqual([{ store: 'own', state: 'unavailable', games: '1 game', note: 'From files on this PC' }]);
  expect(platforms([], scan(games.slice(2)))).toEqual([]);
});
