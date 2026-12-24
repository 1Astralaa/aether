import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Reads from the Windows registry and never changes it. Null if the key isn't there. */
export async function queryRegistry(key: string, options: string[]): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
  try {
    return (await run(reg, ['query', key, ...options], { windowsHide: true, timeout: 10_000, maxBuffer: 16 * 1024 * 1024 })).stdout;
  } catch {
    return null;
  }
}

/** Every key in what `reg query` prints, with its text values by lower-case name. */
export function registryKeys(output: string): { key: string; values: Map<string, string> }[] {
  const keys: { key: string; values: Map<string, string> }[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) keys.push({ key: line.trim(), values: new Map() });
    const [, name, value] = /^\s+(\S.*?)\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/.exec(line) ?? [];
    if (name && value) keys.at(-1)?.values.set(name.toLowerCase(), value);
  }
  return keys;
}
