import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { GameKind } from '../../../shared/home.js';
import type { FoundDownload, FoundGame, StoreAdapter, StoreScan } from '../adapter.js';
import { readAppType } from './app-types.js';
import { findArt } from './art.js';
import { readDownload, SteamLog } from './downloads.js';
import { locateSteam } from './locate.js';
import { group, parseVdf, text, type VdfGroup } from './vdf.js';

const FULLY_INSTALLED = 4;
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const APP_ID = /^[1-9]\d{0,9}$/;
/** Only used when Steam's own record of what something is can't be read. */
const TOOL_NAME = /^(Steamworks Common Redistributables|Steam Linux Runtime|Proton)\b/;

async function readVdf(file: string): Promise<VdfGroup> {
  if ((await stat(file)).size > MAX_FILE_SIZE) throw new Error('The file is too large.');
  return parseVdf(await readFile(file, 'utf8'));
}

async function manifestsIn(steamapps: string): Promise<string[]> {
  return (await readdir(steamapps)).filter((name) => /^appmanifest_\d+\.acf$/i.test(name));
}

/** The parts every record of a game must have. Throws if one is missing. */
function readApp(manifest: VdfGroup): { app: VdfGroup; storeId: string; name: string } {
  const app = group(manifest, 'appstate');
  const storeId = app && text(app, 'appid');
  const name = app && text(app, 'name');
  if (!app || !storeId || !APP_ID.test(storeId) || !name) throw new Error('Something is missing.');
  return { app, storeId, name };
}

/** Network folders are left out, because reading one is a connection. */
export function isOnThisPc(folder: string): boolean {
  return path.isAbsolute(folder) && !/^[\\/]{2}/.test(folder);
}

export class SteamAdapter implements StoreAdapter {
  readonly id = 'steam';
  readonly downloadsAddress = 'steam://open/downloads';
  /** What each app is never changes, so it's only looked up once. */
  private readonly kinds = new Map<string, GameKind | 'tool'>();

  private found: string | null = null;
  private log: SteamLog | null = null;
  /** The last good look at each download, for when Steam is in the middle of writing its file. */
  private lastDownloads = new Map<string, FoundDownload | null>();

  constructor(private readonly locate: () => Promise<string | null> = locateSteam) {}

  launchAddress(storeId: string): string {
    if (!APP_ID.test(storeId)) throw new Error('Not a Steam app id.');
    return `steam://rungameid/${storeId}`;
  }

  async scan(): Promise<StoreScan> {
    const steamFolder = await this.locate();
    if (!steamFolder || !isOnThisPc(steamFolder)) return { found: false, games: [], problems: [] };

    const problems: string[] = [];
    const games = new Map<string, FoundGame>();
    for (const folder of await this.libraryFolders(steamFolder, problems)) {
      for (const game of await this.gamesIn(folder, steamFolder, problems)) {
        if (!games.has(game.storeId)) games.set(game.storeId, game);
      }
    }
    return { found: true, games: [...games.values()], problems };
  }

  async downloads(): Promise<FoundDownload[]> {
    const steamFolder = await this.steamFolder();
    if (!steamFolder) return [];
    this.log ??= new SteamLog(path.join(steamFolder, 'logs', 'content_log.txt'));
    await this.log.update();
    const log = this.log;

    const seen = new Map<string, FoundDownload | null>();
    // Anything skipped here is already explained by `scan`.
    for (const folder of await this.libraryFolders(steamFolder, [])) {
      const steamapps = path.join(folder, 'steamapps');
      const files = await manifestsIn(steamapps).catch(() => []);
      await Promise.all(
        files.map(async (name) => {
          const file = path.join(steamapps, name);
          seen.set(file, await this.downloadFrom(file, steamapps, steamFolder, log).catch(() => this.lastDownloads.get(file) ?? null));
        }),
      );
    }
    this.lastDownloads = seen;
    return [...seen.values()].filter((download) => download !== null);
  }

  private async downloadFrom(file: string, steamapps: string, steamFolder: string, log: SteamLog): Promise<FoundDownload | null> {
    const { app, storeId, name } = readApp(await readVdf(file));
    const download = await readDownload(app, storeId, steamapps, log);
    if (!download || (await this.kindOf(storeId, name, steamFolder)) === 'tool') return null;
    return { storeId, name, ...download, coverFile: (await findArt(steamFolder, storeId)).coverFile };
  }

  /** Where Steam is, or null if it isn't on this PC. Only looked up until it's found, because downloads are checked often. */
  private async steamFolder(): Promise<string | null> {
    this.found ??= await this.locate();
    return this.found && isOnThisPc(this.found) ? this.found : null;
  }

  /** Steam can keep games on several drives. Its own folder always counts, even if the list is damaged. */
  private async libraryFolders(steamFolder: string, problems: string[]): Promise<string[]> {
    const folders = new Map([[path.normalize(steamFolder).toLowerCase(), steamFolder]]);
    try {
      const list = group(await readVdf(path.join(steamFolder, 'steamapps', 'libraryfolders.vdf')), 'libraryfolders');
      for (const [name, entry] of list ?? []) {
        if (!/^\d+$/.test(name)) continue;
        // Older versions of Steam wrote the path on its own, without a group around it.
        const folder = typeof entry === 'string' ? entry : text(entry, 'path');
        if (!folder) continue;
        if (isOnThisPc(folder)) folders.set(path.normalize(folder).toLowerCase(), folder);
        else problems.push(`Skipped ${folder}, because it isn’t on this PC.`);
      }
    } catch {
      problems.push('Steam’s list of drives couldn’t be read, so games on other drives may be missing. Open Steam once, then scan again.');
    }
    return [...folders.values()];
  }

  private async gamesIn(folder: string, steamFolder: string, problems: string[]): Promise<FoundGame[]> {
    const steamapps = path.join(folder, 'steamapps');
    let files: string[];
    try {
      files = await manifestsIn(steamapps);
    } catch {
      problems.push(`${folder} couldn’t be opened. If it’s on another drive, connect the drive and scan again.`);
      return [];
    }
    const found = await Promise.all(
      files.map(async (name) => {
        try {
          return await this.readGame(path.join(steamapps, name), steamFolder);
        } catch {
          problems.push(`Skipped ${name}, because it’s damaged or in use. Try scanning again.`);
          return null;
        }
      }),
    );
    return found.filter((game) => game !== null);
  }

  /** Null for tools and for games that haven't finished installing. */
  private async readGame(file: string, steamFolder: string): Promise<FoundGame | null> {
    const { app, storeId, name } = readApp(await readVdf(file));
    if (!(Number(text(app, 'stateflags')) & FULLY_INSTALLED)) return null;

    const kind = await this.kindOf(storeId, name, steamFolder);
    if (kind === 'tool') return null;

    const size = Number(text(app, 'sizeondisk'));
    const played = new Date(Number(text(app, 'lastplayed')) * 1000);
    return {
      storeId,
      name,
      kind,
      sizeBytes: Number.isSafeInteger(size) && size > 0 ? size : null,
      lastPlayed: played.getTime() > 0 ? played.toISOString() : null,
      ...(await findArt(steamFolder, storeId)),
    };
  }

  private async kindOf(storeId: string, name: string, steamFolder: string): Promise<GameKind | 'tool'> {
    const known = this.kinds.get(storeId);
    if (known) return known;
    const type = await readAppType(steamFolder, Number(storeId));
    if (!type) return TOOL_NAME.test(name) ? 'tool' : 'game';
    const kind = type === 'application' ? 'app' : type === 'tool' || type === 'config' ? 'tool' : 'game';
    this.kinds.set(storeId, kind);
    return kind;
  }
}
