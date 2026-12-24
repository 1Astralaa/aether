import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { GameKind } from '../../../shared/home.js';
import { field, list, text } from '../../shop/feed.js';
import type { FoundGame, StoreAdapter, StoreScan } from '../adapter.js';
import { inside, isFile, isMissing, isOnThisPc, readText } from '../files.js';

/** Where Epic's launchers keep their records. Either can be missing. */
export interface EpicFolders {
  /** The launcher from late 2026 onwards: %LOCALAPPDATA%\com.epicgames.eglv2 */
  current: string | null;
  /** The one before it: %PROGRAMDATA%\Epic\EpicGamesLauncher\Data\Manifests */
  older: string | null;
}

interface EpicGame {
  /** Epic's three names for a game. Its launcher needs all of them. */
  app: string;
  namespace: string;
  item: string;
  game: FoundGame;
}

const ID = /^[\w.-]{1,128}$/;
const PICTURE = /^[0-9a-f]{32}$/;

function epicFolders(): EpicFolders {
  const { LOCALAPPDATA, PROGRAMDATA } = process.env;
  return {
    current: LOCALAPPDATA ? path.join(LOCALAPPDATA, 'com.epicgames.eglv2') : null,
    older: PROGRAMDATA ? path.join(PROGRAMDATA, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests') : null,
  };
}

const newGame = (app: string, name: string, kind: GameKind): FoundGame => ({
  storeId: app, name, kind, sizeBytes: null, minutesPlayed: null, minutesTwoWeeks: null, lastPlayed: null, coverFile: null, heroFile: null,
});

/** Such as Unreal Engine, which Epic lists next to games. */
const kindFrom = (categories: string[]): GameKind => (categories.length && !categories.includes('games') ? 'app' : 'game');

/**
 * Epic's launchers write down each game they install. Neither format is documented. The newer one was
 * checked against real files in December 2026.
 */
export class EpicAdapter implements StoreAdapter {
  readonly id = 'epic';
  private readonly found = new Map<string, EpicGame>();

  constructor(private readonly folders: EpicFolders = epicFolders()) {}

  launchAddress(storeId: string): string {
    const game = this.found.get(storeId);
    if (!game) throw new Error('Not a game Epic has here.');
    return `com.epicgames.launcher://apps/${[game.namespace, game.item, game.app].join('%3A')}?action=launch&silent=true`;
  }

  async scan(): Promise<StoreScan> {
    const problems: string[] = [];
    const older = await this.readOlder(problems);
    const current = await this.readCurrent(problems);
    this.found.clear();
    // The newer launcher takes over from the older one, so its record wins.
    for (const game of [...(older ?? []), ...(current ?? [])]) this.found.set(game.app, game);
    return { found: older !== null || current !== null, games: [...this.found.values()].map(({ game }) => game), problems };
  }

  /** Null if this launcher isn't on this PC. */
  private async readCurrent(problems: string[]): Promise<EpicGame[] | null> {
    const { current } = this.folders;
    if (!current) return null;
    let lines: string[];
    try {
      lines = (await readText(path.join(current, 'installations.jsonl'))).split('\n').filter((line) => line.trim());
    } catch (error) {
      if (isMissing(error)) return null;
      problems.push('Epic’s list of games couldn’t be read. Open Epic once, then scan again.');
      return [];
    }
    // The list is added to as things change, so the last line about a game is the true one.
    const latest = new Map<string, unknown>();
    let damaged = false;
    for (const line of lines) {
      try {
        const entry: unknown = JSON.parse(line);
        const id = text(entry, 'installationId');
        if (id) latest.set(id, entry);
      } catch {
        damaged = true;
      }
    }
    if (damaged) problems.push('Part of Epic’s list of games is damaged or in use, so a game may be missing. Try scanning again.');

    const catalogue = await this.catalogue(current);
    const pictures = await this.pictures(current);
    const games = await Promise.all([...latest.values()].map((entry) => this.readInstallation(entry, catalogue, pictures)));
    return games.filter((game) => game !== null);
  }

  /** Null for add-ons, and for anything whose program isn't on this PC. */
  private async readInstallation(entry: unknown, catalogue: unknown, pictures: Map<string, string>): Promise<EpicGame | null> {
    const [app, namespace, item] = [text(entry, 'artifactId'), text(entry, 'namespace'), text(entry, 'itemId')];
    const folder = text(entry, 'dir');
    const program = text(entry, 'launchExecutable');
    if (!app || !namespace || !item || ![app, namespace, item].every((id) => ID.test(id)) || !folder || !isOnThisPc(folder)) return null;
    if (text(entry, 'parentInstallationId')) return null;
    // Epic keeps a line for games since removed. One being updated is marked as incomplete, so only its program tells them apart.
    const file = program && inside(folder, program);
    if (!file || !(await isFile(file))) return null;

    const about = field(catalogue, 'items', item, 'item');
    if (field(about, 'mainGameItem')) return null;
    const categories = list(about, 'categories').flatMap((category) => text(category, 'path') ?? []);
    const game = newGame(app, text(about, 'title') ?? path.basename(folder), kindFrom(categories));
    const wide = list(about, 'keyImages').find((image) => text(image, 'type') === 'DieselGameBox');
    const picture = text(wide, 'md5')?.toLowerCase();
    return { app, namespace, item, game: { ...game, coverFile: (picture && pictures.get(picture)) || null } };
  }

  /** Epic's saved names and pictures. Without them a game still shows, named after its folder. */
  private async catalogue(current: string): Promise<unknown> {
    try {
      return JSON.parse(await readText(path.join(current, 'cache', 'prod', 'catalog-cache.json')));
    } catch {
      return null;
    }
  }

  /** Epic names each saved picture after the MD5 of what's in it. */
  private async pictures(current: string): Promise<Map<string, string>> {
    const folder = path.join(current, 'images');
    const files = await readdir(folder).catch(() => []);
    return new Map(files.flatMap((file) => {
      const name = path.parse(file).name.toLowerCase();
      return PICTURE.test(name) ? [[name, path.join(folder, file)] as const] : [];
    }));
  }

  private async readOlder(problems: string[]): Promise<EpicGame[] | null> {
    const { older } = this.folders;
    if (!older) return null;
    let files: string[];
    try {
      files = (await readdir(older)).filter((file) => /\.item$/i.test(file));
    } catch {
      return null;
    }
    const games = await Promise.all(
      files.map(async (file) => {
        try {
          return await this.readManifest(JSON.parse(await readText(path.join(older, file))));
        } catch {
          problems.push(`Skipped Epic’s ${file}, because it’s damaged or in use. Try scanning again.`);
          return null;
        }
      }),
    );
    return games.filter((game) => game !== null);
  }

  private async readManifest(entry: unknown): Promise<EpicGame | null> {
    const [app, namespace, item] = [text(entry, 'AppName'), text(entry, 'CatalogNamespace'), text(entry, 'CatalogItemId')];
    const [name, folder, program] = [text(entry, 'DisplayName'), text(entry, 'InstallLocation'), text(entry, 'LaunchExecutable')];
    if (!app || !namespace || !item || !name || !folder || ![app, namespace, item].every((id) => ID.test(id))) throw new Error('Something is missing.');
    // Add-ons name the game they belong to.
    const main = text(entry, 'MainGameAppName');
    if ((main && main !== app) || field(entry, 'bIsIncompleteInstall') === true || !isOnThisPc(folder)) return null;
    const file = program && inside(folder, program);
    if (!file || !(await isFile(file))) return null;
    const size = Number(field(entry, 'InstallSize'));
    const categories = list(entry, 'AppCategories').filter((category) => typeof category === 'string');
    return { app, namespace, item, game: { ...newGame(app, name, kindFrom(categories)), sizeBytes: Number.isSafeInteger(size) && size > 0 ? size : null } };
  }
}
