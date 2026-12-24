import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { group, readVdf, text } from './vdf.js';

/** What Steam has recorded about one game for the person signed in. */
export interface SteamPlaytime {
  minutes: number | null;
  minutesTwoWeeks: number | null;
  /** Seconds since 1970, as Steam writes it. */
  lastPlayed: number;
}

const TWO_WEEKS = 14 * 24 * 60 * 60;

/** Each person who has used Steam on this PC has a folder. The one Steam changed last is whoever is using it now. */
export async function findAccount(steamFolder: string): Promise<string | null> {
  const userdata = path.join(steamFolder, 'userdata');
  let latest: { id: string; at: number } | null = null;
  for (const id of await readdir(userdata).catch(() => [])) {
    if (!/^[1-9]\d{0,9}$/.test(id)) continue;
    const at = await stat(configFile(steamFolder, id)).then((file) => file.mtimeMs, () => null);
    if (at !== null && (!latest || at > latest.at)) latest = { id, at };
  }
  return latest?.id ?? null;
}

const configFile = (steamFolder: string, account: string) => path.join(steamFolder, 'userdata', account, 'config', 'localconfig.vdf');

/** Anything too large to be a real time or date is damage. */
function whole(value: string | null): number | null {
  const number = value === null ? NaN : Number(value);
  return Number.isInteger(number) && number >= 0 && number < 1e11 ? number : null;
}

/**
 * Steam's own playtime for every game, by app id. The file holds other settings too, and Aether only
 * takes the times. Throws if the file is missing or damaged.
 */
export async function readPlaytimes(steamFolder: string, account: string, now = Date.now()): Promise<Map<string, SteamPlaytime>> {
  let apps = await readVdf(configFile(steamFolder, account));
  for (const name of ['userlocalconfigstore', 'software', 'valve', 'steam', 'apps']) {
    const inner = group(apps, name);
    if (!inner) throw new Error('Something is missing.');
    apps = inner;
  }
  const times = new Map<string, SteamPlaytime>();
  for (const [id, app] of apps) {
    if (typeof app === 'string') continue;
    const minutes = whole(text(app, 'playtime'));
    const lastPlayed = whole(text(app, 'lastplayed')) ?? 0;
    // Steam doesn't clear this number until it next opens, so an old one can be left behind.
    const recent = lastPlayed > now / 1000 - TWO_WEEKS;
    times.set(id, { minutes, minutesTwoWeeks: minutes === null ? null : recent ? whole(text(app, 'playtime2wks')) ?? 0 : 0, lastPlayed });
  }
  return times;
}
