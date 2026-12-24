import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Achievement } from '../../../shared/home.js';
import { parseBinary } from './binary.js';
import { group, text, type VdfGroup } from './vdf.js';

/**
 * Steam keeps two files per game in appcache/stats. One lists every achievement, the same for everybody.
 * The other holds what this person has done. Neither format is documented: this was worked out from real
 * files in December 2026.
 *
 *   list       <app id> > stats > <number> > bits > <bit> > name, display and progress
 *              Other entries in stats are counters, such as enemies defeated, that progress can point to.
 *   this person  cache > <number> > data: one bit for each achievement, or the value of a counter
 *                cache > <number> > achievementtimes > <bit>: when it was unlocked
 */
const MAX_FILE_SIZE = 16 * 1024 * 1024;
const PICTURE = /^[0-9a-f]{40}\.(jpg|png)$/;

async function readBinary(file: string): Promise<VdfGroup> {
  if ((await stat(file)).size > MAX_FILE_SIZE) throw new Error('The file is too large.');
  return parseBinary(await readFile(file));
}

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/** Null if Steam hasn't saved a list for this game. Throws if a file is damaged. */
export async function readAchievements(steamFolder: string, account: string | null, appId: string, rarity: Map<string, number>): Promise<Achievement[] | null> {
  const folder = path.join(steamFolder, 'appcache', 'stats');
  let list: VdfGroup;
  try {
    list = await readBinary(path.join(folder, `UserGameStatsSchema_${appId}.bin`));
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  let done: VdfGroup = new Map();
  try {
    if (account) done = await readBinary(path.join(folder, `UserGameStats_${account}_${appId}.bin`));
  } catch (error) {
    // Steam makes this file once there is something to put in it.
    if (!isMissing(error)) throw error;
  }
  return listAchievements(list, done, appId, rarity);
}

/** Text can be the same for everyone, or have a version for each language. */
function words(display: VdfGroup, name: string): string {
  const value = display.get(name);
  return (value instanceof Map ? text(value, 'english') : value) ?? '';
}

/** Some counters hold a decimal number, which Steam stores as the whole number with the same four bytes. */
function counterValue(counter: VdfGroup, saved: string | null): number {
  if (saved === null) return Number(text(counter, 'default') ?? 0);
  if (!/^(float|avgrate|2|3)$/i.test(text(counter, 'type') ?? '')) return Number(saved);
  const bytes = Buffer.alloc(4);
  bytes.writeInt32LE(Number(saved) | 0);
  return bytes.readFloatLE(0);
}

export function listAchievements(list: VdfGroup, saved: VdfGroup, appId: string, rarity: Map<string, number>): Achievement[] {
  const app = group(list, appId);
  if (!app) throw new Error('Something is missing.');
  const stats = group(app, 'stats') ?? new Map<string, VdfGroup>();
  const cache = group(saved, 'cache') ?? new Map<string, VdfGroup>();

  const counters = new Map<string, number>();
  for (const [number, stat] of stats) {
    const name = stat instanceof Map ? text(stat, 'name') : null;
    if (stat instanceof Map && name && !stat.has('bits')) {
      const entry = group(cache, number);
      counters.set(name.toLowerCase(), counterValue(stat, entry && text(entry, 'data')));
    }
  }

  const found: Achievement[] = [];
  for (const [number, stat] of stats) {
    const bits = stat instanceof Map ? group(stat, 'bits') : null;
    if (!bits) continue;
    const entry = group(cache, number);
    const unlockedBits = Number((entry && text(entry, 'data')) ?? 0);
    const times = entry && group(entry, 'achievementtimes');
    for (const [bit, details] of bits) {
      const id = details instanceof Map ? text(details, 'name') : null;
      const display = details instanceof Map ? group(details, 'display') : null;
      if (!(details instanceof Map) || !id || !display || !/^([12]?\d|3[01])$/.test(bit)) continue;
      const unlocked = ((unlockedBits >>> Number(bit)) & 1) === 1;
      const seconds = Number((times && text(times, bit)) ?? 0);
      const picture = text(display, unlocked ? 'icon' : 'icon_gray') ?? '';
      found.push({
        id,
        name: words(display, 'name') || id,
        description: words(display, 'desc'),
        hidden: text(display, 'hidden') === '1',
        unlocked,
        unlockedAt: unlocked && seconds > 0 ? new Date(seconds * 1000).toISOString() : null,
        progress: unlocked ? null : progressOf(details, counters),
        rarity: rarity.get(id) ?? null,
        picture: PICTURE.test(picture) ? picture : null,
      });
    }
  }
  return found;
}

function progressOf(details: VdfGroup, counters: Map<string, number>): Achievement['progress'] {
  const progress = group(details, 'progress');
  const value = progress && group(progress, 'value');
  if (!progress || !value || text(value, 'operation') !== 'statvalue') return null;
  const total = Number(text(progress, 'max_val'));
  const done = counters.get((text(value, 'operand1') ?? '').toLowerCase());
  // "0 of 1" says no more than "locked".
  if (done === undefined || !Number.isFinite(done) || !(total > 1)) return null;
  return { done: Math.min(Math.max(done, 0), total), total };
}

/** Steam names each saved picture after a hash of the name in the list. */
export function pictureFile(steamFolder: string, appId: string, picture: string): string | null {
  if (!PICTURE.test(picture)) return null;
  return path.join(steamFolder, 'appcache', 'achievementscache', appId, createHash('sha1').update(picture).digest('hex'));
}
