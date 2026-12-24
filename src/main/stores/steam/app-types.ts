import { readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Steam keeps a short record of every app it knows about, split across 256 files in
 * appcache/appinfo. The record says whether something is a game, an application or a tool.
 *
 * The format isn't documented. This was worked out from real files in December 2026:
 *
 *   header   44 bytes: magic, universe, file number, file count, records, record table size,
 *            number of names, size of names, size of data, 8 bytes not used here
 *   records  80 bytes each, starting with app id, position in the data and size
 *   names    each ends with a zero byte
 *   data     per app: 20 bytes not used here, then nested values whose names are positions in the list
 */
const MAGIC = 0x0756442a;
const HEADER_SIZE = 44;
const RECORD_SIZE = 80;

const GROUP = 0;
const TEXT = 1;
const GROUP_END = 8;
const NUMBER_SIZES: Record<number, number> = { 2: 4, 3: 4, 4: 4, 6: 4, 7: 8, 10: 8 };

/** Which of the 256 files holds an app: the last byte of the id after mixing (MurmurHash3's final step). */
export function fileNumber(appId: number): number {
  let hash = appId >>> 0;
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash & 0xff;
}

/** The app's type in lower case, such as "game", or null if the file doesn't say. Throws if the file is damaged. */
export function findAppType(file: Buffer, appId: number): string | null {
  if (file.readUInt32LE(0) !== MAGIC) throw new Error('Not a format Aether knows.');
  const records = file.readUInt32LE(16);
  const namesStart = HEADER_SIZE + file.readUInt32LE(20);
  const dataStart = namesStart + file.readUInt32LE(28);

  for (let i = 0; i < records; i++) {
    const record = HEADER_SIZE + i * RECORD_SIZE;
    if (file.readUInt32LE(record) !== appId) continue;
    const names = file.toString('utf8', namesStart, dataStart).split('\0');
    const start = dataStart + file.readUInt32LE(record + 4);
    return readType(file, start + 20, start + file.readUInt32LE(record + 8), names);
  }
  return null;
}

/** Walks the values until it reaches appinfo > common > type. */
function readType(file: Buffer, start: number, end: number, names: string[]): string | null {
  const groups: string[] = [];
  let at = start;
  while (at < end) {
    const kind = file.readUInt8(at++);
    if (kind === GROUP_END) {
      groups.pop();
      continue;
    }
    const name = names[file.readUInt32LE(at)]?.toLowerCase();
    if (name === undefined) throw new Error('A value has no name.');
    at += 4;
    if (kind === GROUP) {
      groups.push(name);
    } else if (kind === TEXT) {
      const stop = file.indexOf(0, at);
      if (stop < 0) throw new Error('Some text never ends.');
      if (name === 'type' && groups.join('/') === 'appinfo/common') return file.toString('utf8', at, stop).toLowerCase();
      at = stop + 1;
    } else {
      const size = NUMBER_SIZES[kind];
      if (size === undefined) throw new Error(`Unknown kind of value: ${kind}.`);
      at += size;
    }
  }
  return null;
}

/** Null when Steam's record is missing or can't be read. The caller then has to judge by name. */
export async function readAppType(steamFolder: string, appId: number): Promise<string | null> {
  const number = fileNumber(appId).toString(16).padStart(2, '0');
  try {
    return findAppType(await readFile(path.join(steamFolder, 'appcache', 'appinfo', `appinfo_${number}.vdf`)), appId);
  } catch {
    return null;
  }
}
