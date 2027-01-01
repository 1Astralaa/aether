import { useEffect, useState, type CSSProperties } from 'react';
import { colourOf, shadeFrom, shadeOf } from '../../shared/colours';
import type { OwnColours } from '../../shared/themes';
import { coloursOf, paint, readable, warnings } from './own-theme';

/** What a game's pictures are mostly made of. Each hue is in degrees. */
export interface GameColours {
  /** The colour that fills most of them. */
  main: number;
  /** How strong it is, from 0 for grey to 1. */
  strength: number;
  /** A second colour that stands out from it, or the same one if there is none. */
  accent: number;
}

/** How wide and high each picture is made before looking at it. That is enough to see its colours. */
const SIZE = 48;
/** How many slices the colour wheel is cut into. */
const SLICES = 36;
/** Weaker than this looks grey. */
const GREY = 0.03;
/** As strong as colours in game art usually get. */
const VIVID = 0.16;
/** How much of the pictures must have some colour. Less than this is a black and white game with a small coloured logo. */
const ENOUGH = 0.04;
/** How far round the wheel the second colour must be, in degrees. */
const APART = 50;

const between = (one: number, two: number) => Math.abs(((one - two + 540) % 360) - 180);

/** The middle of the colours near the fullest slice, or null if there are none. */
function fullest(slices: number[], allowed: (hue: number) => boolean): { hue: number; weight: number } | null {
  const near = (at: number) => [-1, 0, 1].map((by) => (at + by + SLICES) % SLICES);
  const hueAt = (at: number) => ((at + 0.5) * 360) / SLICES;
  const sums = slices.map((_, at) => (allowed(hueAt(at)) ? near(at).reduce((sum, one) => sum + slices[one]!, 0) : 0));
  const weight = Math.max(...sums);
  if (!weight) return null;
  const at = sums.indexOf(weight);
  const [before, , after] = near(at).map((one) => slices[one]! / weight) as [number, number, number];
  return { hue: (hueAt(at) + ((after - before) * 360) / SLICES + 360) % 360, weight };
}

/** Finds the colours in some pictures, each as red, green, blue and see-through from 0 to 255. Null if they're almost all grey. */
export function findColours(pictures: Uint8ClampedArray[]): GameColours | null {
  const area = new Array<number>(SLICES).fill(0);
  const bright = new Array<number>(SLICES).fill(0);
  let [seen, coloured, total] = [0, 0, 0];
  for (const pixels of pictures) {
    for (let at = 0; at < pixels.length; at += 4) {
      if (pixels[at + 3]! < 128) continue;
      seen++;
      const { light, strong, hue } = shadeOf(pixels[at]!, pixels[at + 1]!, pixels[at + 2]!);
      // Almost black or white has a hue too, but nobody would see it.
      if (strong < GREY || light < 0.12 || light > 0.97) continue;
      const slice = Math.floor((hue / 360) * SLICES) % SLICES;
      coloured++;
      total += strong;
      area[slice]! += strong;
      // A small bright part, such as a sunset, counts for more here than a large dull one.
      bright[slice]! += strong * strong * light;
    }
  }
  if (!seen || coloured / seen < ENOUGH) return null;
  const main = fullest(area, () => true)!;
  const most = fullest(bright, () => true)!;
  const other = fullest(bright, (hue) => between(hue, main.hue) >= APART);
  return { main: main.hue, strength: Math.min(1, total / coloured / VIVID), accent: other && other.weight >= most.weight * 0.12 ? other.hue : main.hue };
}

/** A theme in a game's colours. Everything stays about as light or dark as it was, so a dark theme stays dark. Null if it couldn't be made easy to read. */
export function inColours(theme: OwnColours, { main, strength, accent }: GameColours): OwnColours | null {
  const much = 0.45 + 0.55 * strength;
  const { bg, panel, ink, mute, pri } = Object.fromEntries(Object.entries(theme).map(([part, colour]) => [part, shadeFrom(colour)])) as Record<keyof OwnColours, ReturnType<typeof shadeFrom>>;
  const dark = ink.light > bg.light;
  const shade = (light: number, strong: number, hue = main) => colourOf({ light, strong: strong * much, hue });
  const dressed = readable({
    // Pure black stays black, for screens that turn those parts off. Pure white has to give a little to have any colour.
    bg: bg.light < 0.05 ? theme.bg : dark ? shade(bg.light, 0.05) : shade(Math.min(bg.light, 0.955), 0.03),
    panel: dark ? shade(panel.light, 0.07) : shade(Math.min(panel.light, 0.905), 0.05),
    ink: shade(ink.light, 0.015),
    mute: shade(mute.light, 0.035),
    pri: dark ? shade(Math.min(0.86, Math.max(0.8, pri.light)), 0.15, accent) : shade(0.5, 0.16, accent),
  });
  return warnings(dressed).length ? null : dressed;
}

/** High contrast keeps its colours, because whoever chose it needs them. */
const KEEPS = 'high-contrast';
/** The colours of Aether's own themes, which never change. */
const known = new Map<string, OwnColours>();

/** What puts a game's colours on part of the page, or nothing if it keeps the theme's. */
export function dressGame({ id, own }: { id: string; own?: OwnColours }, game: GameColours | null): CSSProperties | undefined {
  if (!game || id === KEEPS) return undefined;
  if (!own && !known.has(id)) known.set(id, coloursOf(id));
  const theme = own ?? known.get(id)!;
  const dressed = inColours(theme, game);
  return dressed ? { ...paint(dressed), '--around': theme.bg, color: 'var(--ink)' } as CSSProperties : undefined;
}

/** What is in a picture, made small. Null if it can't be loaded, or the page isn't allowed to look at it. */
async function look(address: string): Promise<Uint8ClampedArray | null> {
  try {
    const picture = new Image();
    // Without this the page could show it, but not look at its colours.
    picture.crossOrigin = 'anonymous';
    picture.src = address;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(picture, 0, 0, SIZE, SIZE);
    return pen.getImageData(0, 0, SIZE, SIZE).data;
  } catch {
    return null;
  }
}

/** The colours in a game's pictures, once they have been looked at. Nothing leaves the page. An empty list, or null while there is nothing to show yet, has none. */
export function useGameColours(pictures: (string | null | undefined)[] | null): GameColours | null {
  const addresses = [...new Set((pictures ?? []).filter((one) => typeof one === 'string'))];
  const key = addresses.join('\n');
  const [found, setFound] = useState<{ key: string; colours: GameColours | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let current = true;
    void Promise.all(addresses.map(look)).then((seen) => current && setFound({ key, colours: findColours(seen.filter((one) => one !== null)) }));
    return () => {
      current = false;
    };
  }, [key]);
  return key && found?.key === key ? found.colours : null;
}
