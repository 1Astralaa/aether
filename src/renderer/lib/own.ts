import { STORE_NAMES, type OwnChoice, type OwnFile, type StoreId } from '../../shared/home';
import { toBase64 } from './sound';

/** The same as in src-tauri/core/src/stores/own.rs. */
export const LONGEST_NAME = 60;
export const LONGEST_OPTIONS = 1000;

/** What to call a copy in a sentence, such as "Play from your file". */
export const copyName = (store: StoreId): string => (store === 'own' ? 'your file' : STORE_NAMES[store]);

/** The last part of a path. */
export const fileName = (path: string): string => path.split(/[\\/]/).at(-1) || path;

const WIDTH = 920;
const HEIGHT = 430;
const BIGGEST_FILE = 50 * 1024 * 1024;

interface Scene {
  id: string;
  /** What it shows. */
  label: string;
  src: string;
}

/** Drawn for Aether, in flat colours that suit every theme. */
const scene = (id: string, label: string, shapes: string): Scene => ({
  id,
  label,
  src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 460 215">${shapes}</svg>`)}`,
});

export const SCENES: Scene[] = [
  scene('night', 'A moon over the sea', '<path fill="#27396b" d="M0 0h460v215H0z"/><path fill="#f7e3a1" d="M237 43a46 46 0 1 0 47 66 38 38 0 0 1-47-66z"/><g fill="#f7e3a1"><circle cx="86" cy="48" r="2.5"/><circle cx="138" cy="92" r="2"/><circle cx="352" cy="40" r="2.5"/><circle cx="398" cy="86" r="2"/></g><path fill="#17254a" d="M0 146q58-14 115 0t115 0 115 0 115 0v69H0z"/><path fill="#0d1833" d="M0 176q46-12 92 0t92 0 92 0 92 0 92 0v39H0z"/>'),
  scene('sunset', 'A sun going down behind hills', '<path fill="#f4a6a0" d="M0 0h460v215H0z"/><circle cx="230" cy="132" r="58" fill="#fde9bf"/><path fill="#c94f63" d="M0 146q80-34 170-8t170-4 120 6v75H0z"/><path fill="#7a2745" d="M0 182q90-24 190-4t270-8v45H0z"/>'),
  scene('peaks', 'Mountains', '<path fill="#dad5f2" d="M0 0h460v215H0z"/><circle cx="352" cy="54" r="22" fill="#fff"/><path fill="#8d80c9" d="M0 168 84 84l58 58 76-88 92 100 62-54 88 76v39H0z"/><path fill="#4d3f8f" d="m0 194 72-52 66 44 84-62 86 62 70-42 82 46v25H0z"/>'),
  scene('forest', 'A forest', '<path fill="#8fd6bd" d="M0 0h460v215H0z"/><circle cx="112" cy="62" r="28" fill="#fdf3cf"/><path fill="#3f9b82" d="m30 180 38-92 38 92zm92 0 44-116 44 116zm112 0 36-84 36 84zm84 0 48-122 48 122z"/><path fill="#14524a" d="m-8 215 44-88 44 88zm94 0 36-68 36 68zm86 0 46-96 46 96zm104 0 38-72 38 72zm82 0 44-92 44 92z"/><path fill="#0e3b36" d="M0 196h460v19H0z"/>'),
  scene('city', 'A city at night', '<path fill="#3d2a5c" d="M0 0h460v215H0z"/><circle cx="118" cy="58" r="24" fill="#ffd9a0"/><path fill="#6b4a8c" d="M0 120h52V86h48v50h44V70h56v74h40V96h64v44h46V78h52v52h58v85H0z"/><path fill="#21153a" d="M0 158h38v-34h56v44h50v-26h62v36h44v-64h58v52h48v-30h54v40h50v59H0z"/><path fill="#ffc46b" d="M52 138h8v10h-8zm20 0h8v10h-8zm92 18h8v10h-8zm22 0h8v10h-8zm80-26h8v10h-8zm20 0h8v10h-8zm-20 22h8v10h-8zm106 0h8v10h-8zm20 0h8v10h-8z"/>'),
  scene('orbit', 'A planet with a ring', '<path fill="#123b4d" d="M0 0h460v215H0z"/><g fill="#d6f3f5"><circle cx="70" cy="46" r="2.5"/><circle cx="118" cy="150" r="2"/><circle cx="386" cy="52" r="2.5"/><circle cx="342" cy="172" r="2"/><circle cx="420" cy="128" r="2"/></g><circle cx="230" cy="108" r="58" fill="#f2946b"/><path fill="#d96f55" d="M174 122q56 22 113-2a58 58 0 0 1-113 2z"/><path fill="none" stroke="#fbe1b6" stroke-width="9" stroke-linecap="round" d="M176 90c-46 16-68 34-62 46 9 18 80 10 152-16s120-60 112-78c-5-11-38-11-84 2"/>'),
];

/** A cover to start from, so that files added one after another don't all look the same. The same file always gets the same one. */
export function firstScene(file: string): string {
  let sum = 0;
  for (const letter of file) sum = (sum * 31 + letter.codePointAt(0)!) % 1_000_003;
  return SCENES[sum % SCENES.length]!.id;
}

/** The cover chosen for a file. `picture` is base64 of the owner's own, from `readCover`. */
export type CoverChoice = { kind: 'keep' } | { kind: 'plain' } | { kind: 'scene'; id: string } | { kind: 'picture'; picture: string };

/** What to show for it, or null for its name on a plain cover. */
export function coverSource(choice: CoverChoice, own?: OwnFile): string | null {
  if (choice.kind === 'keep') return own?.cover ?? null;
  if (choice.kind === 'scene') return SCENES.find(({ id }) => id === choice.id)?.src ?? null;
  return choice.kind === 'picture' ? `data:image/webp;base64,${choice.picture}` : null;
}

/** The largest part of the middle of a picture that has a cover's shape. */
export function coverPart(width: number, height: number): { x: number; y: number; width: number; height: number } {
  const across = Math.min(width, (height * WIDTH) / HEIGHT);
  const down = (across * HEIGHT) / WIDTH;
  return { x: (width - across) / 2, y: (height - down) / 2, width: across, height: down };
}

async function drawCover(picture: CanvasImageSource, width: number, height: number): Promise<string> {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const pen = canvas.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  const part = coverPart(width, height);
  pen.drawImage(picture, part.x, part.y, part.width, part.height, 0, 0, WIDTH, HEIGHT);
  const cover = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
  return toBase64(new Uint8Array(await cover.arrayBuffer()));
}

/** Turns the owner's own picture into a cover. The file is only read. Drawing it again leaves out anything hidden in it, such as where a photo was taken. */
export async function readCover(file: File): Promise<{ picture: string } | { problem: string }> {
  if (file.size > BIGGEST_FILE) return { problem: 'That file is over 50 MB. Choose a smaller picture.' };
  let found: ImageBitmap;
  try {
    found = await createImageBitmap(file);
  } catch {
    return { problem: `Aether couldn’t open ${file.name}. Choose a PNG, JPG, WebP or GIF picture.` };
  }
  const picture = await drawCover(found, found.width, found.height);
  found.close();
  return { picture };
}

/** What to send the engine, which only keeps finished pictures. */
export async function coverToSend(choice: CoverChoice): Promise<OwnChoice['cover']> {
  if (choice.kind === 'keep' || choice.kind === 'plain') return { kind: choice.kind };
  if (choice.kind === 'picture') return { kind: 'new', picture: choice.picture };
  const picture = new Image();
  picture.src = coverSource(choice)!;
  await picture.decode();
  return { kind: 'new', picture: await drawCover(picture, WIDTH, HEIGHT) };
}
