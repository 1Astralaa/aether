import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { exampleStardust } from '../preview/games';
import { isWorn, ITEMS, itemsIn, priceLine, stardustLine, usedIn, useLabel, WORTH } from '../src/renderer/lib/stardust';
import type { NimbusItem, Stardust } from '../src/shared/home';

const engine = readFileSync('src-tauri/core/src/stardust.rs', 'utf8');
const item = (over: Partial<NimbusItem> = {}): NimbusItem => ({ id: 'beanie', place: 'head', price: 1500, unlocked: false, used: false, ...over });
const stardust = (over: Partial<Stardust> = {}): Stardust => ({ balance: 0, earned: 0, fresh: 0, freshFor: 0, items: [], ...over });

it('has a name and a picture for each thing in the engine', () => {
  const kinds = [...engine.matchAll(/^ {4}item\("([^"]+)", (?:"(\w+)"|THING), (\d+)\)/gm)].map(([, id, place = 'thing', price]) => ({ id, place, price: Number(price) }));
  expect(Object.keys(ITEMS)).toEqual(kinds.map(({ id }) => id));
  expect(exampleStardust.items.map(({ id, place, price }) => ({ id, place, price }))).toEqual(kinds);
  const outfits = readFileSync('src/renderer/components/Outfit.tsx', 'utf8');
  const styles = readFileSync('src/renderer/styles/app.css', 'utf8');
  for (const { id, place } of kinds) {
    if (place === 'wall' || place === 'rug') expect(styles).toContain(`='${id}']`);
    else {
      const file = `assets/${isWorn({ place: place as NimbusItem['place'] }) ? 'outfits' : 'room'}/${id}.svg`;
      expect(existsSync(file)).toBe(true);
      expect(outfits).toContain(file);
    }
  }
});

it('says the same as the engine about what an achievement is worth', () => {
  for (const { stardust: amount, players } of WORTH) expect(engine).toContain(players ? `share < ${players.match(/\d+/)![0]}.0 => ${amount},` : `_ => ${amount},`);
});

it('sorts out what he wears from what is in his room', () => {
  const all = stardust({ items: [item({ used: true }), item({ id: 'plant', place: 'thing' }), item({ id: 'cloud-bed', place: 'bed', used: true })] });
  expect(itemsIn(all, 'outfits').map(({ id }) => id)).toEqual(['beanie']);
  expect(itemsIn(all, 'room').map(({ id }) => id)).toEqual(['plant', 'cloud-bed']);
  expect(usedIn(all)).toEqual(['beanie', 'cloud-bed']);
  expect([item(), item({ used: true }), item({ place: 'rug' }), item({ place: 'rug', used: true })].map(useLabel)).toEqual(['Put on', 'Take off', 'Use', 'Put away']);
});

it('says what there is and what is missing', () => {
  expect(priceLine(item(), 1500)).toBe('1,500 stardust');
  expect(priceLine(item(), 260)).toBe('1,500 stardust, 1,240 to go');
  expect(stardustLine(stardust())).toBeNull();
  expect(stardustLine(stardust({ fresh: 40, freshFor: 1 }))).toBe('Nimbus got 40 stardust for an achievement. Spend it in his room.');
  expect(stardustLine(stardust({ fresh: 5240, freshFor: 212 }))).toBe('Nimbus got 5,240 stardust for 212 achievements. Spend it in his room.');
});
