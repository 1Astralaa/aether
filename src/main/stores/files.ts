import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const LARGEST_TEXT = 16 * 1024 * 1024;

/** Network folders are left out, because reading one is a connection. */
export function isOnThisPc(folder: string): boolean {
  return path.isAbsolute(folder) && !/^[\\/]{2}/.test(folder);
}

/** A file a store's record names inside a game's folder, or null if it points anywhere else. */
export function inside(folder: string, name: string): string | null {
  const file = path.resolve(folder, name.replace(/[\\/]+/g, path.sep));
  const from = path.relative(folder, file);
  return from && !from.startsWith('..') && !path.isAbsolute(from) ? file : null;
}

export const isFile = (file: string): Promise<boolean> => stat(file).then((found) => found.isFile(), () => false);

/** Throws if it's missing or too large to be a real record. */
export async function readText(file: string): Promise<string> {
  if ((await stat(file)).size > LARGEST_TEXT) throw new Error('The file is too large.');
  return (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
}

export const isMissing = (error: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');
