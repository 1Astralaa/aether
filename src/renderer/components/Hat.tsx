import { createContext, useContext } from 'react';
import christmas from '../../../assets/figure/hat-christmas.svg';
import easter from '../../../assets/figure/hat-easter.svg';
import halloween from '../../../assets/figure/hat-halloween.svg';
import valentines from '../../../assets/figure/hat-valentines.svg';
import party from '../../../assets/figure/hat.svg';
import type { Season } from '../../shared/seasons';
import { wearsHat } from '../lib/mascot';
import { part } from './Figure';
import { useOutfit } from './Outfit';

/** The season that is on, unless the owner has turned them off. */
export const SeasonNow = createContext<Season | null>(null);

const HATS: Record<Season['id'], string> = { christmas, easter, halloween, valentines, 'new-year': party };

/** What Nimbus has on his head. One the owner unlocked and put on him comes first. The party hat is for birthdays and New Year, whether or not Aether dresses up. */
export function useHat(now: Date): string | null {
  const season = useContext(SeasonNow);
  const { hat } = useOutfit();
  if (hat) return hat;
  return wearsHat(now) ? party : season && HATS[season.id];
}

export function Hat({ now }: { now: Date }) {
  const hat = useHat(now);
  return hat ? part(hat, 'critter-hat') : null;
}
