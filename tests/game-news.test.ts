import { expect, it } from 'vitest';
import { gameNewsEmpty, gameNewsNote, NO_GAME_NEWS, postLabels, postsToShow } from '../src/renderer/lib/game-news';
import type { GamePost, LibraryGame } from '../src/shared/home';

const post = (over: Partial<GamePost>): GamePost => ({ id: '1', gameId: 'a', title: 'News', summary: null, kind: 'news', video: false, picture: null, at: '2026-12-24T12:00:00.000Z', ...over });
const NOW = new Date(2026, 11, 24, 12);
const CHECKED = { ...NO_GAME_NEWS, checkedAt: new Date(2026, 11, 24, 9, 5).toISOString() };

it('labels what each post is', () => {
  expect(postLabels(post({}))).toEqual(['News']);
  expect(postLabels(post({ video: true }))).toEqual(['Video']);
  expect(postLabels(post({ kind: 'update', video: true }))).toEqual(['Update', 'Video']);
  expect(postLabels(post({ kind: 'stream' }))).toEqual(['Livestream']);
});

it('leaves out posts about games that have left the library', () => {
  const library = [{ id: 'a' } as LibraryGame];
  expect(postsToShow([post({}), post({ id: '2', gameId: 'gone' })], library).map((shown) => shown.post.id)).toEqual(['1']);
});

it('says when it was checked, and when some may be missing', () => {
  expect(gameNewsNote(NO_GAME_NEWS, NOW)).toBeUndefined();
  expect(gameNewsNote(CHECKED, NOW)).toBe('From Steam, checked today at 09:05. Opens in your browser.');
  expect(gameNewsNote({ ...CHECKED, failed: true }, NOW)).toContain('Steam didn’t answer');
});

it('says why there is nothing to show', () => {
  expect(gameNewsEmpty(NO_GAME_NEWS, true, true)).toContain('Checking');
  expect(gameNewsEmpty(NO_GAME_NEWS, false, false)).toContain('Offline');
  expect(gameNewsEmpty({ ...NO_GAME_NEWS, failed: true }, true, false)).toContain('couldn’t be reached');
  expect(gameNewsEmpty(CHECKED, true, false)).toContain('last 3 months');
  expect(gameNewsEmpty(NO_GAME_NEWS, true, false)).toContain('News appears here');
});
