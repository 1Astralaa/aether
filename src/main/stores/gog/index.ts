import path from 'node:path';
import { field, list, text } from '../../shop/feed.js';
import type { FoundGame, Program, StoreAdapter, StoreScan } from '../adapter.js';
import { inside, isFile, isOnThisPc, readText } from '../files.js';
import { queryRegistry, registryKeys } from '../registry.js';

const ID = /^[1-9]\d{0,19}$/;

const readGames = () => queryRegistry('HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', ['/s']);

/** Splits a line of options the way Windows does, without a shell. */
export function splitOptions(line: string): string[] {
  return [...line.matchAll(/(?:[^\s"]|"[^"]*")+/g)].map(([option]) => option.replaceAll('"', ''));
}

/**
 * GOG's installers add each game to the registry, with or without GOG Galaxy, and leave a file in the game's
 * folder that says how to start it.
 */
export class GogAdapter implements StoreAdapter {
  readonly id = 'gog';
  private readonly programs = new Map<string, Program>();

  constructor(private readonly registry: () => Promise<string | null> = readGames) {}

  async scan(): Promise<StoreScan> {
    const output = await this.registry();
    const programs = new Map<string, Program>();
    const problems: string[] = [];
    const games: FoundGame[] = [];
    for (const { key, values } of registryKeys(output ?? '')) {
      const storeId = values.get('gameid') ?? key.split('\\').at(-1)!;
      const folder = values.get('path');
      // Add-ons depend on their game. The key that holds the list has no folder.
      if (!ID.test(storeId) || !folder || values.has('dependson') || programs.has(storeId)) continue;
      if (!isOnThisPc(folder)) continue;
      const known = values.get('gamename') ?? null;
      const { name, program } = await this.readFolder(folder, storeId, values.get('exe') ?? null);
      if (!program) {
        problems.push(`Skipped ${known ?? folder} from GOG, because its program couldn’t be found. If it’s on another drive, connect the drive and scan again.`);
        continue;
      }
      programs.set(storeId, program);
      games.push({
        storeId, name: name ?? known ?? path.basename(folder), kind: 'game', sizeBytes: null, minutesPlayed: null, minutesTwoWeeks: null, lastPlayed: null, coverFile: null, heroFile: null,
      });
    }
    this.programs.clear();
    for (const [id, program] of programs) this.programs.set(id, program);
    return { found: output !== null, games, problems };
  }

  program(storeId: string): Program {
    const program = this.programs.get(storeId);
    if (!program) throw new Error('Not a game GOG has here.');
    return program;
  }

  private async readFolder(folder: string, storeId: string, registered: string | null): Promise<{ name: string | null; program: Program | null }> {
    let info: unknown = null;
    try {
      info = JSON.parse(await readText(path.join(folder, `goggame-${storeId}.info`)));
    } catch {
      // The registry says enough to start most games.
    }
    const name = text(info, 'name');
    const files = list(info, 'playTasks').filter((task) => text(task, 'type') === 'FileTask');
    const task = files.find((one) => field(one, 'isPrimary') === true) ?? files[0];
    const file = inside(folder, text(task, 'path') ?? registered ?? '');
    if (!file || !/\.exe$/i.test(file) || !(await isFile(file))) return { name, program: null };
    const start = text(task, 'workingDir');
    return { name, program: { file, options: splitOptions(text(task, 'arguments') ?? ''), folder: (start && inside(folder, start)) || (start === null && task ? folder : path.dirname(file)) } };
  }
}
