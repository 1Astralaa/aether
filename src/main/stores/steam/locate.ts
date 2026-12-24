import path from 'node:path';
import { queryRegistry, registryKeys } from '../registry.js';

const PLACES = [
  ['HKCU\\Software\\Valve\\Steam', 'SteamPath'],
  ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'],
] as const;

/** Reads where Steam is installed from the Windows registry. Null if Steam isn't there. */
export async function locateSteam(): Promise<string | null> {
  for (const [key, name] of PLACES) {
    const value = registryKeys((await queryRegistry(key, ['/v', name])) ?? '')[0]?.values.get(name.toLowerCase());
    if (value) return path.normalize(value);
  }
  return null;
}
