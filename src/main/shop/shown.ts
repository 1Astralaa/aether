import type { NetworkGate } from '../net/gate.js';
import { ART_SCHEME } from '../library.js';
import type { Pictures } from './pictures.js';

const WAIT = 15_000;
const AT_ONCE = 6;

/** Store pictures the interface may show. Each is downloaded the first time it is shown, then kept. */
export class ShownPictures {
  /** Every picture that may be shown, by the name it is saved under. */
  private readonly known = new Map<string, string>();
  private readonly downloads = new Map<string, Promise<void>>();
  private downloading = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    /** The part of the art address that is just for these, such as "shop". */
    private readonly host: string,
    private readonly gate: NetworkGate,
    private readonly pictures: Pictures,
  ) {}

  /** The address the interface uses for a picture on a store's site. */
  show(address: string): string {
    const name = this.pictures.name(address);
    this.known.set(name, address);
    return `${ART_SCHEME}://${this.host}/${name}`;
  }

  /** The file behind an address from `show`. Null for anything else. */
  async file(address: string): Promise<string | null> {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return null;
    }
    const picture = url.host === this.host ? this.known.get(url.pathname.slice(1)) : undefined;
    if (!picture) return null;
    if (!(await this.pictures.has(picture)) && this.gate.online) {
      let download = this.downloads.get(picture);
      if (!download) {
        download = this.download(picture).finally(() => this.downloads.delete(picture));
        this.downloads.set(picture, download);
      }
      await download;
    }
    return (await this.pictures.has(picture)) ? this.pictures.file(this.pictures.name(picture)) : null;
  }

  private async download(address: string): Promise<void> {
    if (this.downloading >= AT_ONCE) await new Promise<void>((ready) => this.waiting.push(ready));
    else this.downloading += 1;
    try {
      await this.pictures.save(address, await this.gate.request(address, 'Downloaded game pictures', { signal: AbortSignal.timeout(WAIT) }));
    } catch {
      // The game shows a plain cover instead.
    } finally {
      const next = this.waiting.shift();
      // The next one takes this one's place.
      if (next) next();
      else this.downloading -= 1;
    }
  }
}
