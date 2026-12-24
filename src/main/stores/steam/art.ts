import { readdir } from 'node:fs/promises';
import path from 'node:path';

const COVERS = ['library_header.jpg', 'header.jpg'];
const HEROES = ['library_hero.jpg'];

/**
 * Finds pictures Steam has already saved for a game. Each is either in the game's own
 * folder or one folder further in, depending on when Steam saved it.
 */
export async function findArt(steamFolder: string, appId: string): Promise<{ coverFile: string | null; heroFile: string | null }> {
  const folder = path.join(steamFolder, 'appcache', 'librarycache', appId);
  const found = new Map<string, string>();
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile()) found.set(entry.name, path.join(folder, entry.name));
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      for (const name of await readdir(path.join(folder, entry.name))) {
        if (!found.has(name)) found.set(name, path.join(folder, entry.name, name));
      }
    }
  } catch {
    // No pictures, or some can't be read. Use any found so far.
  }
  const first = (names: string[]) => names.map((name) => found.get(name)).find((file) => file !== undefined) ?? null;
  return { coverFile: first(COVERS), heroFile: first(HEROES) };
}
