import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { GameKind } from '../../../shared/home.js';
import { isOnThisPc } from '../files.js';
import { AccountProblem, type AccountSource, type FoundDetails, type FoundDownload, type FoundGame, type OwnedGame, type StoreAdapter, type StoreScan } from '../adapter.js';
import { findAccount, readPlaytimes, type SteamPlaytime } from './account.js';
import { pictureFile, readAchievements } from './achievements.js';
import { readAppType } from './app-types.js';
import { findArt } from './art.js';
import { readDownload, SteamLog } from './downloads.js';
import { locateSteam } from './locate.js';
import { ownedGames, readKey, steamId } from './owned.js';
import { readSavedPage } from './page.js';
import { group, readVdf, text, type VdfGroup } from './vdf.js';

const FULLY_INSTALLED = 4;
/** How many games to look up at once, so a big library doesn't open hundreds of files together. */
const AT_ONCE = 16;
const APP_ID = /^[1-9]\d{0,9}$/;
/** Only used when Steam's own record of what something is can't be read. */
const TOOL_NAME = /^(Steamworks Common Redistributables|Steam Linux Runtime|Proton)\b/;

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

/** Steam writes the last time played in two places, and either can be behind. */
function withPlaytime(game: FoundGame, times: SteamPlaytime | undefined): FoundGame {
  if (!times) return game;
  const last = Math.max(game.lastPlayed ? Date.parse(game.lastPlayed) : 0, times.lastPlayed * 1000);
  return {
    ...game,
    minutesPlayed: times.minutes,
    minutesTwoWeeks: times.minutesTwoWeeks,
    lastPlayed: last > 0 ? new Date(last).toISOString() : null,
  };
}

export class SteamAdapter implements StoreAdapter {
  readonly id = 'steam';
  readonly downloadsAddress = 'steam://open/downloads';
  /** What each app is never changes, so it's only looked up once. */
  private readonly kinds = new Map<string, GameKind | 'tool'>();

  readonly account: AccountSource = {
    keyPage: 'https://steamcommunity.com/dev/apikey',
    readKey,
    ownedGames,
    findAccountId: async () => {
      const steamFolder = await this.steamFolder();
      const account = steamFolder && (await findAccount(steamFolder));
      if (!account) throw new AccountProblem('Aether couldn’t tell which Steam account you use. Open Steam on this PC and sign in, then try again.');
      return steamId(account);
    },
  };

  private found: string | null = null;
  private log: SteamLog | null = null;
  /** The last good look at each download, for when Steam is in the middle of writing its file. */
  private lastDownloads = new Map<string, FoundDownload | null>();

  constructor(private readonly locate: () => Promise<string | null> = locateSteam) {}

  launchAddress(storeId: string): string {
    if (!APP_ID.test(storeId)) throw new Error('Not a Steam app id.');
    return `steam://rungameid/${storeId}`;
  }

  installAddress(storeId: string): string {
    if (!APP_ID.test(storeId)) throw new Error('Not a Steam app id.');
    return `steam://install/${storeId}`;
  }

  async describeOwned(games: OwnedGame[]): Promise<FoundGame[]> {
    const steamFolder = await this.steamFolder();
    const found: FoundGame[] = [];
    for (let i = 0; i < games.length; i += AT_ONCE) {
      const described = await Promise.all(
        games.slice(i, i + AT_ONCE).map(async (game): Promise<FoundGame | null> => {
          const kind = steamFolder ? await this.kindOf(game.storeId, game.name, steamFolder) : 'game';
          if (kind === 'tool') return null;
          const art = steamFolder ? await findArt(steamFolder, game.storeId) : { coverFile: null, heroFile: null };
          return { ...game, kind, sizeBytes: null, ...art };
        }),
      );
      found.push(...described.filter((game) => game !== null));
    }
    return found;
  }

  async scan(): Promise<StoreScan> {
    const steamFolder = await this.locate();
    if (!steamFolder || !isOnThisPc(steamFolder)) return { found: false, games: [], problems: [] };

    const problems: string[] = [];
    const playtimes = await this.playtimes(steamFolder, problems);
    const games = new Map<string, FoundGame>();
    for (const folder of await this.libraryFolders(steamFolder, problems)) {
      for (const game of await this.gamesIn(folder, steamFolder, problems)) {
        if (!games.has(game.storeId)) games.set(game.storeId, withPlaytime(game, playtimes?.get(game.storeId)));
      }
    }
    return { found: true, games: [...games.values()], problems };
  }

  /** Null, with a note in `problems`, when Steam's times are there but can't be read. */
  private async playtimes(steamFolder: string, problems: string[]): Promise<Map<string, SteamPlaytime> | null> {
    const account = await findAccount(steamFolder);
    if (!account) return null;
    try {
      return await readPlaytimes(steamFolder, account);
    } catch {
      problems.push('Steam’s record of your playtime couldn’t be read, so times are missing. Open Steam once, then scan again.');
      return null;
    }
  }

  async details(storeId: string): Promise<FoundDetails> {
    const steamFolder = await this.steamFolder();
    if (!steamFolder || !APP_ID.test(storeId)) throw new Error('Not a game Steam has here.');
    const account = await findAccount(steamFolder);
    const { about, developers, rarity } = await readSavedPage(steamFolder, account, storeId);
    try {
      return { about, developers, achievements: await readAchievements(steamFolder, account, storeId, rarity), problem: null };
    } catch {
      return { about, developers, achievements: null, problem: 'Steam’s record of your achievements couldn’t be read. It may be in use, so close this page and open it again.' };
    }
  }

  achievementPicture(storeId: string, picture: string): string | null {
    return this.found && APP_ID.test(storeId) ? pictureFile(this.found, storeId, picture) : null;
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
      minutesPlayed: null,
      minutesTwoWeeks: null,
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
