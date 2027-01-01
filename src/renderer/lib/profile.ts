import type { LibraryGame, LibraryScan, Profile, StoreAccount, StoreId, Week } from '../../shared/home';
import armour from '../assets/profile/armour.webp';
import beard from '../assets/profile/beard.svg';
import beauty from '../assets/profile/beauty.webp';
import buns from '../assets/profile/buns.svg';
import catAndFrog from '../assets/profile/cat-and-frog.webp';
import cat from '../assets/profile/cat.webp';
import dragon from '../assets/profile/dragon.webp';
import freckles from '../assets/profile/freckles.svg';
import fringe from '../assets/profile/fringe.svg';
import glasses from '../assets/profile/glasses.svg';
import grin from '../assets/profile/grin.svg';
import hippo from '../assets/profile/hippo.webp';
import mascot from '../assets/profile/mascot.webp';
import mohawk from '../assets/profile/mohawk.svg';
import mountain from '../assets/profile/mountain.webp';
import sunglasses from '../assets/profile/sunglasses.svg';
import tiger from '../assets/profile/tiger.webp';
import unicorn from '../assets/profile/unicorn.webp';
import vanGogh from '../assets/profile/van-gogh.webp';
import wave from '../assets/profile/wave.webp';
import wheatField from '../assets/profile/wheat-field.webp';
import { timePlayed } from './game';
import { gameCount } from './library';
import { toBase64 } from './sound';

/** These are the same as in src-tauri/core/src/profile.rs. */
export const LONGEST_NAME = 30;
export const LONGEST_STATUS = 150;

interface ChoosablePicture {
  id: string;
  src: string;
  /** What it shows, and who made it. */
  label: string;
}

/** Where each one came from is in assets/profile/SOURCES.md. The ids are the same as in src-tauri/core/src/profile.rs. */
export const PICTURES: { title: string; pictures: ChoosablePicture[] }[] = [
  {
    title: 'Characters',
    pictures: [
      { id: 'mascot', src: mascot, label: 'Nimbus, Aether’s mascot' },
      { id: 'grin', src: grin, label: 'Big grin' },
      { id: 'sunglasses', src: sunglasses, label: 'Sunglasses' },
      { id: 'glasses', src: glasses, label: 'Glasses' },
      { id: 'buns', src: buns, label: 'Two buns' },
      { id: 'beard', src: beard, label: 'Beard' },
      { id: 'freckles', src: freckles, label: 'Freckles' },
      { id: 'fringe', src: fringe, label: 'Fringe' },
      { id: 'mohawk', src: mohawk, label: 'Mohawk and sunglasses' },
    ],
  },
  {
    title: 'Art',
    pictures: [
      { id: 'wave', src: wave, label: 'The Great Wave, by Hokusai' },
      { id: 'van-gogh', src: vanGogh, label: 'Self-Portrait with a Straw Hat, by Vincent van Gogh' },
      { id: 'wheat-field', src: wheatField, label: 'Wheat Field with Cypresses, by Vincent van Gogh' },
      { id: 'mountain', src: mountain, label: 'Vesper Bell at Mii Temple, by Utagawa Hiroshige' },
      { id: 'cat', src: cat, label: 'Cat Seen from Behind, by Kawabata Gyokushō' },
      { id: 'cat-and-frog', src: catAndFrog, label: 'Cat Catching a Frog, by Kawanabe Kyōsai' },
      { id: 'tiger', src: tiger, label: 'Tiger, by Gan Ku' },
      { id: 'dragon', src: dragon, label: 'Jewel-Holding Dragon, Japan, 18th century' },
      { id: 'unicorn', src: unicorn, label: 'The Unicorn Rests in a Garden, a tapestry from about 1500' },
      { id: 'hippo', src: hippo, label: 'A hippo from ancient Egypt' },
      { id: 'armour', src: armour, label: 'Samurai armour, Japan, 17th century' },
      { id: 'beauty', src: beauty, label: 'Head of a Beauty, by Keisai Eisen' },
    ],
  },
];

export const NO_PROFILE: Profile = { name: null, picture: 'mascot', own: null, status: null };

/** The file or address of the chosen picture. */
export function pictureOf({ picture, own }: Pick<Profile, 'picture' | 'own'>): string {
  if (picture === null && own) return own;
  return PICTURES.flatMap(({ pictures }) => pictures).find(({ id }) => id === picture)?.src ?? mascot;
}

/** How many dots across. Big enough for the largest place it shows, on a sharp screen. */
const SIZE = 384;
const BIGGEST_FILE = 50 * 1024 * 1024;

/** The largest square in the middle of a picture. */
export function middle(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side };
}

/**
 * Turns the owner's own picture into a small square one. The file is only read. Drawing it again leaves out anything hidden in
 * it, such as where a photo was taken.
 */
export async function readPicture(file: File): Promise<{ picture: string } | { problem: string }> {
  if (file.size > BIGGEST_FILE) return { problem: 'That file is over 50 MB. Choose a smaller picture.' };
  let found: ImageBitmap;
  try {
    found = await createImageBitmap(file);
  } catch {
    return { problem: `Aether couldn’t open ${file.name}. Choose a PNG, JPG, WebP or GIF picture.` };
  }
  const { x, y, side } = middle(found.width, found.height);
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const pen = canvas.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(found, x, y, side, side, 0, 0, SIZE, SIZE);
  found.close();
  const small = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
  return { picture: toBase64(new Uint8Array(await small.arrayBuffer())) };
}

export interface Totals {
  games: number;
  installed: number;
  /** Null if there is no record of any. */
  minutes: number | null;
  /** The part of it that only Aether timed. */
  timed: number;
}

/** Apps are left out, as they are everywhere time is added up. */
export function totals(library: LibraryGame[]): Totals {
  const games = library.filter(({ kind }) => kind === 'game');
  const recorded = games.flatMap(({ minutesPlayed }) => minutesPlayed ?? []);
  return { games: games.length, installed: games.filter(({ installed }) => installed).length, minutes: recorded.length ? recorded.reduce((sum, minutes) => sum + minutes, 0) : null, timed: games.reduce((sum, { minutesTimed = 0 }) => sum + minutesTimed, 0) };
}

/** Where the total comes from. */
export function totalsNote(minutes: number | null, timed: number): string {
  if (minutes === null) return 'Connect Steam, or play something while Aether is open';
  if (!timed) return 'In total, as your stores recorded it';
  return timed === minutes ? 'Timed by Aether' : `As your stores recorded it, with ${timePlayed(timed)} timed by Aether`;
}

export interface Platform {
  store: StoreId;
  state: StoreAccount['state'];
  /** Such as "96 games". */
  games: string;
  note: string;
}

/** What each store has, and then how many games the owner added. Only a connected one, or one with its own list on this PC, can say everything the owner has, so the others never claim to. */
export function platforms(accounts: StoreAccount[], scan: LibraryScan): Platform[] {
  const added = scan.games.filter((game) => game.kind === 'game' && game.own).length;
  const stores = accounts.map(({ store, state }): Platform => {
    const games = scan.games.filter((game) => game.kind === 'game' && game.stores.includes(store));
    const installed = games.filter((game) => game.installedFrom.includes(store)).length;
    if (state === 'hidden') return { store, state, games: 'Hidden', note: 'Disconnected, so its games are out of view' };
    if (state === 'connected') return { store, state, games: gameCount(games.length), note: `${installed} installed` };
    if (!scan.storesFound.includes(store)) return { store, state, games: 'No games', note: 'Not found on this PC' };
    if (scan.storesWhole?.includes(store)) return { store, state, games: gameCount(games.length), note: `${installed} installed` };
    return { store, state, games: gameCount(installed), note: 'Only counts installed games' };
  });
  return added ? [...stores, { store: 'own', state: 'unavailable', games: gameCount(added), note: 'From files on this PC' }] : stores;
}

/** Such as "May 2019". */
export const monthOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** Midday, so that no time zone can move it to another day. */
export const weekday = (day: string, style: 'long' | 'short' = 'long') => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: style });

/** Such as "3 games, mostly Saltwind". */
export function weekGames({ gameCount: games, most }: Week): string {
  if (!most) return 'Nothing played';
  return games === 1 ? `All on ${most}` : `${gameCount(games)}, mostly ${most}`;
}

/** What the week's time does and doesn't include, so that it never claims to be more than it is. */
export function weekNote({ since, missedMinutes }: Week): string {
  const lines = ['Timed while Aether was open.'];
  if (since) lines.push(`Aether started timing your games on ${weekday(since)}, so anything before that is missing.`);
  lines.push(missedMinutes ? `The total also has ${timePlayed(missedMinutes)} that Steam counted while Aether was closed, but Steam doesn’t say which days.` : 'Time you played while it was closed can be missing.');
  return lines.join(' ');
}
