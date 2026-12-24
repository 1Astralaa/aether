import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileNumber } from '../src/main/stores/steam/app-types';

// Made-up Steam files. None of this comes from a real PC.

export const newFolder = () => mkdtemp(path.join(tmpdir(), 'aether-test-'));

export async function write(folder: string, name: string, contents: string | Buffer): Promise<void> {
  const file = path.join(folder, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

const escape = (value: string) => value.replace(/[\\"]/g, '\\$&');

export const libraryList = (folders: string[]) =>
  `"libraryfolders"\n{\n${folders.map((folder, i) => `"${i}"\n{\n"path"\t\t"${escape(folder)}"\n"apps"\n{\n"10"\t\t"1"\n}\n}\n`).join('')}}\n`;

export const manifest = (appid: number, name: string, over: Record<string, string> = {}) => {
  const values = { appid: String(appid), name, StateFlags: '4', LastPlayed: '0', SizeOnDisk: '1048576', ...over };
  return `"AppState"\n{\n${Object.entries(values).map(([key, value]) => `\t"${key}"\t\t"${escape(value)}"\n`).join('')}\t"UserConfig"\n\t{\n\t}\n}\n`;
};

const uint32 = (...values: number[]) => {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => bytes.writeUInt32LE(value >>> 0, i * 4));
  return bytes;
};

/** A file in the layout described in app-types.ts. */
export function appInfoFile(apps: { appId: number; type: string }[]): Buffer {
  const names = ['appinfo', 'appid', 'common', 'name', 'type'];
  const text = Buffer.from(names.map((name) => `${name}\0`).join(''));
  const [GROUP, TEXT, NUMBER, END] = [0, 1, 2, 8].map((kind) => Buffer.from([kind]));
  const data = apps.map(({ appId, type }) =>
    Buffer.concat([
      Buffer.alloc(20), GROUP!, uint32(0), NUMBER!, uint32(1, appId), GROUP!, uint32(2),
      TEXT!, uint32(3), Buffer.from('Made up\0'), TEXT!, uint32(4), Buffer.from(`${type}\0`), END!, END!, END!,
    ]),
  );
  let offset = 0;
  const records = apps.map(({ appId }, i) => {
    const record = Buffer.concat([uint32(appId, offset, data[i]!.length, 64), Buffer.alloc(64)]);
    offset += data[i]!.length;
    return record;
  });
  const header = Buffer.concat([uint32(0x0756442a, 1, 0, 256, apps.length, apps.length * 80, names.length, text.length, offset), Buffer.alloc(8)]);
  return Buffer.concat([header, ...records, text, ...data]);
}

export const appInfoName = (appId: number) => `appcache/appinfo/appinfo_${fileNumber(appId).toString(16).padStart(2, '0')}.vdf`;

export type BinaryValue = string | number | { float: number } | { [name: string]: BinaryValue };

/** A file in the layout described in binary.ts. */
export function binaryFile(values: { [name: string]: BinaryValue }): Buffer {
  const parts = Object.entries(values).map(([name, value]) => {
    const head = (kind: number) => Buffer.concat([Buffer.from([kind]), Buffer.from(`${name}\0`)]);
    if (typeof value === 'string') return Buffer.concat([head(1), Buffer.from(`${value}\0`)]);
    if (typeof value === 'number') return Buffer.concat([head(2), uint32(value)]);
    if (typeof value.float === 'number') {
      const bytes = Buffer.alloc(4);
      bytes.writeFloatLE(value.float);
      return Buffer.concat([head(3), bytes]);
    }
    return Buffer.concat([head(0), binaryFile(value as { [name: string]: BinaryValue })]);
  });
  return Buffer.concat([...parts, Buffer.from([8])]);
}

/** Steam's settings for one person, with playtimes by app id. */
export const localConfig = (apps: Record<string, Record<string, string>>) =>
  `"UserLocalConfigStore"\n{\n"Software" { "Valve" { "Steam" { "apps" {\n${Object.entries(apps)
    .map(([id, values]) => `"${id}" { ${Object.entries(values).map(([key, value]) => `"${key}" "${value}"`).join(' ')} }\n`)
    .join('')}} } } }\n}\n`;
