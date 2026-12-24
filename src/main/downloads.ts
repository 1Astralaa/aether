import { STORE_NAMES, type ActionResult, type DownloadStatus, type GameDownload, type StoreId } from '../shared/home.js';
import { ART_SCHEME } from './library.js';
import type { StoreAdapter } from './stores/adapter.js';

const ORDER: DownloadStatus[] = ['downloading', 'installing', 'preparing', 'waiting', 'paused', 'stopped'];

/** What the stores' own apps are downloading. Aether only watches: it can't start, pause or cancel one. */
export class Downloads {
  private covers = new Map<string, string>();
  private checking: Promise<GameDownload[]> | null = null;

  constructor(
    private readonly adapters: StoreAdapter[],
    private readonly openAddress: (address: string) => Promise<void>,
  ) {}

  /** Asked for every few seconds, so a slow look is shared instead of piling up. */
  get(): Promise<GameDownload[]> {
    this.checking ??= this.check().finally(() => {
      this.checking = null;
    });
    return this.checking;
  }

  private async check(): Promise<GameDownload[]> {
    const covers = new Map<string, string>();
    const found = await Promise.all(
      this.adapters.map(async (adapter) => {
        const downloads = (await adapter.downloads?.().catch(() => [])) ?? [];
        return downloads.map(({ storeId, coverFile, ...download }): GameDownload => {
          const cover = coverFile && `${ART_SCHEME}://${adapter.id}/${storeId}/cover`;
          if (cover) covers.set(cover, coverFile);
          return { ...download, id: `${adapter.id}:${storeId}`, store: adapter.id, cover };
        });
      }),
    );
    this.covers = covers;
    return found.flat().sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name, 'en-GB'));
  }

  async openPage(store: StoreId): Promise<ActionResult> {
    const address = this.adapters.find(({ id }) => id === store)?.downloadsAddress;
    const name = STORE_NAMES[store];
    if (!address) return { ok: false, message: `Aether can’t open ${name}’s downloads. Open ${name} yourself.` };
    try {
      await this.openAddress(address);
      return { ok: true, message: `Asked ${name} to show its downloads.` };
    } catch {
      return { ok: false, message: `${name} didn’t open. Open it yourself, then go to its downloads.` };
    }
  }

  /** The picture of a game that isn't in the library yet, or null for anything else. */
  artFile(address: string): string | null {
    return this.covers.get(address) ?? null;
  }
}
