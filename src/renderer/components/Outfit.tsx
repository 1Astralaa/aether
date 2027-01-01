import { createContext, useContext } from 'react';
import beanie from '../../../assets/outfits/beanie.svg';
import bowTie from '../../../assets/outfits/bow-tie.svg';
import cap from '../../../assets/outfits/cap.svg';
import crown from '../../../assets/outfits/crown.svg';
import flowerCrown from '../../../assets/outfits/flower-crown.svg';
import greenCape from '../../../assets/outfits/green-cape.svg';
import greenCapeCollar from '../../../assets/outfits/green-cape-collar.svg';
import medal from '../../../assets/outfits/medal.svg';
import nightCape from '../../../assets/outfits/night-cape.svg';
import nightCapeCollar from '../../../assets/outfits/night-cape-collar.svg';
import redCape from '../../../assets/outfits/red-cape.svg';
import redCapeCollar from '../../../assets/outfits/red-cape-collar.svg';
import roundGlasses from '../../../assets/outfits/round-glasses.svg';
import scarf from '../../../assets/outfits/scarf.svg';
import starGlasses from '../../../assets/outfits/star-glasses.svg';
import sunglasses from '../../../assets/outfits/sunglasses.svg';
import topHat from '../../../assets/outfits/top-hat.svg';
import wizardHat from '../../../assets/outfits/wizard-hat.svg';
import arcade from '../../../assets/room/arcade.svg';
import cloudBed from '../../../assets/room/cloud-bed.svg';
import fishTank from '../../../assets/room/fish-tank.svg';
import lamp from '../../../assets/room/lamp.svg';
import plant from '../../../assets/room/plant.svg';
import recordPlayer from '../../../assets/room/record-player.svg';
import telescope from '../../../assets/room/telescope.svg';

/** What Nimbus has on, and what is in his room, by id. */
export const Wearing = createContext<readonly string[]>([]);

const HATS: Record<string, string> = { beanie, cap, 'flower-crown': flowerCrown, 'top-hat': topHat, 'wizard-hat': wizardHat, crown };
const FACES: Record<string, string> = { 'round-glasses': roundGlasses, sunglasses, 'star-glasses': starGlasses };
const NECKS: Record<string, string> = { 'bow-tie': bowTie, scarf, medal };
/** The cape, and the part of it under his chin. */
const CAPES: Record<string, [string, string]> = { 'red-cape': [redCape, redCapeCollar], 'green-cape': [greenCape, greenCapeCollar], 'night-cape': [nightCape, nightCapeCollar] };
/** What stands on the floor of his room, from left to right. */
export const THINGS: Record<string, string> = { plant, arcade, 'record-player': recordPlayer, 'fish-tank': fishTank, telescope, lamp };
export const BEDS: Record<string, string> = { 'cloud-bed': cloudBed };

/** The pictures of what he is wearing. */
export function useOutfit() {
  const ids = useContext(Wearing);
  const one = <Art,>(all: Record<string, Art>) => ids.map((id) => all[id]).find(Boolean);
  return { hat: one(HATS), face: one(FACES), neck: one(NECKS), cape: one(CAPES) };
}
