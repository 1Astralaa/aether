import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const PLACES = [
  ['HKCU\\Software\\Valve\\Steam', 'SteamPath'],
  ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'],
] as const;

/** Picks the value out of what `reg query` prints. */
export function registryValue(output: string, name: string): string | null {
  for (const line of output.split(/\r?\n/)) {
    const [, found, value] = /^\s+(\S+)\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/.exec(line) ?? [];
    if (found?.toLowerCase() === name.toLowerCase() && value) return value;
  }
  return null;
}

/** Reads where Steam is installed from the Windows registry. Null if Steam isn't there. */
export async function locateSteam(): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
  for (const [key, name] of PLACES) {
    try {
      const { stdout } = await run(reg, ['query', key, '/v', name], { windowsHide: true, timeout: 5000 });
      const value = registryValue(stdout, name);
      if (value) return path.normalize(value);
    } catch {
      // The key doesn't exist, so try the next place.
    }
  }
  return null;
}
