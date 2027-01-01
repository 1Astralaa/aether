import type { NimbusItem, Stardust } from '../../shared/home';
import { count } from './game';

/** What each thing for Nimbus is called. The engine has the same ids, with what they cost, in `src-tauri/core/src/stardust.rs`. */
export const ITEMS: Record<string, string> = {
  beanie: 'Bobble hat',
  cap: 'Red cap',
  'flower-crown': 'Flower crown',
  'top-hat': 'Top hat',
  'wizard-hat': 'Wizard’s hat',
  crown: 'Golden crown',
  'round-glasses': 'Round glasses',
  sunglasses: 'Sunglasses',
  'star-glasses': 'Star glasses',
  'bow-tie': 'Bow tie',
  scarf: 'Stripy scarf',
  medal: 'Medal',
  'red-cape': 'Red cape',
  'green-cape': 'Green cape',
  'night-cape': 'Night sky cape',
  plant: 'House plant',
  lamp: 'Cosy lamp',
  'record-player': 'Record player',
  'fish-tank': 'Fish tank',
  telescope: 'Telescope',
  arcade: 'Arcade machine',
  'striped-wall': 'Striped wallpaper',
  'starry-wall': 'Starry wallpaper',
  'rainbow-rug': 'Rainbow rug',
  'night-rug': 'Night sky rug',
  'cloud-bed': 'Cloud bed',
};

/** How much each achievement is worth, by the share of players who have it. The first is for the rest. The same as `worth` in the engine. */
export const WORTH = [
  { stardust: 10, players: null },
  { stardust: 20, players: 'under 50%' },
  { stardust: 40, players: 'under 20%' },
  { stardust: 80, players: 'under 5%' },
];

export type Section = 'outfits' | 'room';

const WORN: NimbusItem['place'][] = ['head', 'face', 'neck', 'cape'];

export const isWorn = ({ place }: Pick<NimbusItem, 'place'>) => WORN.includes(place);

export const itemsIn = ({ items }: Stardust, section: Section) => items.filter((item) => isWorn(item) === (section === 'outfits'));

/** What his button does with something he has. */
export const useLabel = (item: NimbusItem) => (isWorn(item) ? (item.used ? 'Take off' : 'Put on') : item.used ? 'Put away' : 'Use');

/** What it costs, or how much more he needs. */
export function priceLine({ price }: NimbusItem, balance: number): string {
  return balance >= price ? `${count(price)} stardust` : `${count(price)} stardust, ${count(price - balance)} to go`;
}

/** What to say when there is more, or null if there isn't. */
export function stardustLine({ fresh, freshFor }: Stardust): string | null {
  if (!fresh) return null;
  return `Nimbus got ${count(fresh)} stardust for ${freshFor === 1 ? 'an achievement' : `${count(freshFor)} achievements`}. Spend it in his room.`;
}

/** What he has on and in his room, by id. */
export const usedIn = ({ items }: Stardust) => items.filter(({ used }) => used).map(({ id }) => id);
