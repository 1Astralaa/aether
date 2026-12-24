import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const LARGEST = 5 * 1024 * 1024;
const NAME = /^[a-f0-9]{40}$/;

const isPicture = (bytes: Buffer) =>
  bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
  bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ||
  (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP');

/** Store pictures, saved in Aether's own folder so that looking at the Store never needs the internet. */
export class Pictures {
  constructor(private readonly folder: string) {}

  name(address: string): string {
    return createHash('sha1').update(address).digest('hex');
  }

  file(name: string): string | null {
    return NAME.test(name) ? path.join(this.folder, name) : null;
  }

  async has(address: string): Promise<boolean> {
    return stat(this.file(this.name(address))!).then(() => true, () => false);
  }

  async save(address: string, response: Response): Promise<void> {
    if (!response.ok || Number(response.headers.get('content-length')) > LARGEST) {
      await response.body?.cancel();
      return;
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > LARGEST || !isPicture(bytes)) return;
    await mkdir(this.folder, { recursive: true });
    await writeFile(this.file(this.name(address))!, bytes);
  }

  /** Deletes saved pictures that no game uses any more. */
  async keepOnly(addresses: string[]): Promise<void> {
    const keep = new Set(addresses.map((address) => this.name(address)));
    const files = await readdir(this.folder).catch(() => []);
    await Promise.all(files.filter((file) => NAME.test(file) && !keep.has(file)).map((file) => rm(path.join(this.folder, file), { force: true })));
  }
}
