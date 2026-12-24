import path from 'node:path';
import type { FoundGame, Program, StoreAdapter, StoreScan } from '../adapter.js';
import { inside, isFile, isMissing, isOnThisPc, readText } from '../files.js';
import { queryRegistry, registryKeys } from '../registry.js';

const PACKAGES = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages';
const ROOT = 'PackageRootFolder';
const APP = /^[\w.-]{1,64}$/;
/** Windows' own parts of the Xbox app, which can carry a game's file without being one. */
const NOT_A_GAME = /^Microsoft\.(Gaming(Services|App)|Xbox)/i;

const readPackages = () => queryRegistry(PACKAGES, ['/s', '/v', ROOT]);

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’' };

/** One value from the first element with this name. The files are small and always written by Microsoft's tools. */
export function attribute(xml: string, element: string, name: string): string | null {
  const [tag] = new RegExp(`<${element}\\s[^>]*>`).exec(xml) ?? [];
  const value = tag && new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  const found = value ? (value[2] ?? value[3] ?? '') : '';
  return found.replace(/&(amp|lt|gt|quot|apos);/g, (_all, entity: string) => ENTITIES[entity]!).trim() || null;
}

/** Windows' short name for a package, from its full one: the first and last of five parts. */
export function familyName(fullName: string): string | null {
  const [, name, publisher] = /^([\w.-]{1,50})_[\d.]+_\w*_[\w.~-]*_([a-z0-9]{13})$/i.exec(fullName) ?? [];
  return name && publisher ? `${name}_${publisher}` : null;
}

/** "Studio.TestGameTwo" becomes "Test Game Two", for games whose name is only in Windows' own language files. */
const readable = (name: string) => name.split('.').at(-1)!.replace(/([a-z\d])([A-Z])/g, '$1 $2');

/** Windows lists every app it has installed. The ones that are Xbox games have a MicrosoftGame.config file. */
export class XboxAdapter implements StoreAdapter {
  readonly id = 'xbox';
  private readonly programs = new Map<string, Program>();

  constructor(private readonly registry: () => Promise<string | null> = readPackages) {}

  async scan(): Promise<StoreScan> {
    const output = await this.registry();
    const problems: string[] = [];
    const programs = new Map<string, Program>();
    const found = await Promise.all(
      registryKeys(output ?? '').map(async ({ key, values }) => {
        const family = familyName(key.split('\\').at(-1)!);
        const folder = values.get(ROOT.toLowerCase());
        if (!family || !folder || !isOnThisPc(folder) || NOT_A_GAME.test(family)) return null;
        try {
          return await this.readGame(family, folder);
        } catch (error) {
          if (!isMissing(error)) problems.push(`Skipped ${readable(family.split('_')[0]!)} from Xbox, because its files couldn’t be read. Try scanning again.`);
          return null;
        }
      }),
    );
    const games: FoundGame[] = [];
    for (const one of found) {
      if (!one || programs.has(one.game.storeId)) continue;
      programs.set(one.game.storeId, one.program);
      games.push(one.game);
    }
    this.programs.clear();
    for (const [id, program] of programs) this.programs.set(id, program);
    return { found: output !== null, games, problems };
  }

  program(storeId: string): Program {
    const program = this.programs.get(storeId);
    if (!program) throw new Error('Not a game Xbox has here.');
    return program;
  }

  private async readGame(family: string, folder: string): Promise<{ game: FoundGame; program: Program }> {
    const config = await readText(path.join(folder, 'MicrosoftGame.config'));
    const app = attribute(await readText(path.join(folder, 'AppxManifest.xml')), 'Application', 'Id');
    if (!app || !APP.test(app)) throw new Error('Something is missing.');
    const names = [attribute(config, 'ShellVisuals', 'DefaultDisplayName'), attribute(config, 'Executable', 'OverrideDisplayName')];
    const picture = async (name: string) => {
      const value = attribute(config, 'ShellVisuals', name);
      const file = value && /\.png$/i.test(value) ? inside(folder, value) : null;
      return file && (await isFile(file)) ? file : null;
    };
    return {
      game: {
        storeId: family,
        name: names.find((name) => name && !name.startsWith('ms-resource:')) ?? readable(family.split('_')[0]!),
        kind: 'game', sizeBytes: null, minutesPlayed: null, minutesTwoWeeks: null, lastPlayed: null,
        coverFile: (await picture('SplashScreenImage')) ?? (await picture('Square480x480Logo')),
        heroFile: null,
      },
      // Windows' own way to open an installed app by name.
      program: { file: path.join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), options: [`shell:AppsFolder\\${family}!${app}`], folder: null },
    };
  }
}
