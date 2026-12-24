import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** What Steam saved the last time it showed this game's page. Any part of it can be missing. */
export interface SteamPage {
  about: string | null;
  developers: string[];
  /** The share of players who have each achievement, from 0 to 100. Steam only saves some of them. */
  rarity: Map<string, number>;
}

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '’', '&nbsp;': ' ' };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const field = (value: unknown, name: string): unknown => (isObject(value) ? value[name] : undefined);
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The file is a list of pairs: the name of a section, then what's in it. */
export function readPage(json: string): SteamPage {
  const sections = new Map(array(JSON.parse(json)).map((pair) => [field(pair, '0'), field(field(pair, '1'), 'data')]));

  const snippet = field(sections.get('descriptions'), 'strSnippet');
  const developers = array(field(sections.get('associations'), 'rgDevelopers')).map((one) => field(one, 'strName'));

  const rarity = new Map<string, number>();
  const add = (id: unknown, achievement: unknown) => {
    const share = field(achievement, 'flAchieved');
    if (typeof id === 'string' && typeof share === 'number' && share >= 0 && share <= 100) rarity.set(id, share);
  };
  const map = sections.get('achievementmap');
  if (typeof map === 'string') {
    try {
      for (const app of array(JSON.parse(map))) for (const pair of array(field(app, '1'))) add(field(pair, '0'), field(pair, '1'));
    } catch {
      // The rest is still worth having.
    }
  }
  for (const list of ['vecHighlight', 'vecUnachieved', 'vecAchievedHidden']) {
    for (const achievement of array(field(sections.get('achievements'), list))) add(field(achievement, 'strID'), achievement);
  }

  return {
    about: typeof snippet === 'string' && snippet.trim() ? snippet.trim().replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity]!) : null,
    developers: developers.filter((name): name is string => typeof name === 'string' && name !== ''),
    rarity,
  };
}

export async function readSavedPage(steamFolder: string, account: string | null, appId: string): Promise<SteamPage> {
  const nothing: SteamPage = { about: null, developers: [], rarity: new Map() };
  if (!account) return nothing;
  const file = path.join(steamFolder, 'userdata', account, 'config', 'librarycache', `${appId}.json`);
  try {
    if ((await stat(file)).size > MAX_FILE_SIZE) return nothing;
    return readPage(await readFile(file, 'utf8'));
  } catch {
    return nothing;
  }
}
