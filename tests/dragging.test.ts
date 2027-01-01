import { expect, it } from 'vitest';
import { isDrag, readDrop } from '../src/renderer/lib/dragging';

it('only starts once the mouse has moved a little, so a shaky click still opens the game', () => {
  const from = { x: 100, y: 100 };
  expect([isDrag(from, { x: 104, y: 103 }), isDrag(from, { x: 108, y: 100 })]).toEqual([false, true]);
});

it('only drops on Favourites or a collection', () => {
  expect([readDrop('favourites'), readDrop('12'), readDrop(undefined), readDrop(''), readDrop('hidden')]).toEqual(['favourites', 12, null, null, null]);
});
