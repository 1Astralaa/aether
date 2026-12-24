import { open } from 'node:fs/promises';
import path from 'node:path';
import type { DownloadStatus } from '../../../shared/home.js';
import type { FoundDownload } from '../adapter.js';
import { group, text, type VdfGroup } from './vdf.js';

/**
 * Steam has no documented way for another app to follow a download, so this puts three of its own files together:
 *
 *   appmanifest_<app>.acf                          the sizes. Steam doesn't keep the amount done up to date here while it downloads.
 *   logs/content_log.txt                           what Steam is doing, how many pieces each part has, and the speed once a minute.
 *   steamapps/downloading/state_<app>_<part>.patch one record for each finished piece.
 *
 * The first two were checked against real files in December 2026. The third comes from someone else's measurements
 * (github.com/PatrykGolebiowski/elgato-superior-steam/pull/31), so anything unexpected in it means "not known".
 */
const LONGEST_READ = 8 * 1024 * 1024;
const STATE_MARK = 'MO42';
const STATE_HEADER = 24;
const STATE_RECORD = 24;
/** Steam writes to its log at least once a minute while it downloads. */
const QUIET_AFTER = 150_000;

const INSTALLED = 4;
const RUNNING = 256;
const PAUSED = 512;
const STARTED = 1024;
const UNINSTALLING = 2048;

const LINE = /^\[(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)\] (.*?)\s*$/;
const STATE = /^AppID (\d+) state changed : ([^(]*)/;
const DOING = /^AppID (\d+) (?:App )?update changed : (.*)$/;
const PIECES = /^Downloading (\d+) chunks for depot (\d+) \((\d+)\)/;
const SPEED = /^Current download rate: (\d+)[.,](\d+) Mbps/;

const words = (list: string) => new Set(list.split(',').map((word) => word.trim().toLowerCase()));

/** Follows the end of Steam's log, reading only what was added since last time. */
export class SteamLog {
  readonly states = new Map<string, Set<string>>();
  readonly doing = new Map<string, Set<string>>();
  /** How many pieces a part has, by part and version. */
  readonly pieces = new Map<string, number>();
  speed: { mbps: number; at: Date } | null = null;
  lastLine: Date | null = null;
  private position = 0;
  private started = false;
  private unfinished = '';

  constructor(private readonly file: string) {}

  /** Keeps what it knew if the log is missing or can't be read. */
  async update(): Promise<void> {
    try {
      const handle = await open(this.file, 'r');
      try {
        const { size } = await handle.stat();
        // Steam starts a new log when the old one is full.
        if (size < this.position) this.started = false;
        if (!this.started) {
          this.position = Math.max(0, size - LONGEST_READ);
          this.unfinished = '';
          this.started = true;
        }
        const bytes = Buffer.alloc(Math.min(size - this.position, LONGEST_READ));
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, this.position);
        this.position += bytesRead;
        const lines = (this.unfinished + bytes.toString('latin1', 0, bytesRead)).split('\n');
        this.unfinished = lines.pop()!;
        for (const line of lines) this.read(line);
      } finally {
        await handle.close();
      }
    } catch {
      // Without the log, the sizes still show.
    }
  }

  private read(line: string): void {
    const [, year, month, day, hour, minute, second, said] = LINE.exec(line) ?? [];
    if (said === undefined) return;
    const at = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
    this.lastLine = at;
    let match: RegExpExecArray | null;
    if ((match = STATE.exec(said))) {
      this.states.set(match[1]!, words(match[2]!));
    } else if ((match = DOING.exec(said))) {
      this.doing.set(match[1]!, words(match[2]!));
    } else if ((match = PIECES.exec(said))) {
      const part = `${match[2]}:${match[3]}`;
      // After a pause Steam may count only what is left, so the largest count is the whole part.
      this.pieces.set(part, Math.max(Number(match[1]), this.pieces.get(part) ?? 0));
    } else if ((match = SPEED.exec(said))) {
      this.speed = { mbps: Number(`${match[1]}.${match[2]}`), at };
    }
  }
}

const bytesIn = (app: VdfGroup, name: string) => {
  const size = Number(text(app, name));
  return Number.isSafeInteger(size) && size > 0 ? size : null;
};

/** How much of a download is finished, from 0 to 1, or null if Steam's files don't say. */
async function shareDone(app: VdfGroup, storeId: string, steamapps: string, log: SteamLog): Promise<{ share: number | null; changed: number }> {
  let [total, done, changed, known] = [0, 0, 0, false];
  for (const [part, about] of group(app, 'stageddepots') ?? []) {
    if (!/^\d+$/.test(part) || typeof about === 'string') continue;
    const size = bytesIn(about, 'size');
    if (!size) continue;
    total += size;
    const finished = await finishedPieces(path.join(steamapps, 'downloading', `state_${storeId}_${part}.patch`));
    if (!finished) continue;
    known = true;
    changed = Math.max(changed, finished.changed);
    if (!finished.count) continue;
    const pieces = log.pieces.get(`${part}:${text(about, 'manifest')}`);
    if (!pieces || finished.count > pieces) return { share: null, changed };
    done += size * (finished.count / pieces);
  }
  return { share: known ? done / total : null, changed };
}

async function finishedPieces(file: string): Promise<{ count: number; changed: number } | null> {
  try {
    const handle = await open(file, 'r');
    try {
      const { size, mtimeMs } = await handle.stat();
      const mark = Buffer.alloc(STATE_MARK.length);
      await handle.read(mark, 0, mark.length, 0);
      if (mark.toString('latin1') !== STATE_MARK || size < STATE_HEADER) return null;
      return { count: Math.floor((size - STATE_HEADER) / STATE_RECORD), changed: mtimeMs };
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

/** Null when Steam isn't downloading or updating this app, or has only noticed that an update exists. */
export async function readDownload(
  app: VdfGroup,
  storeId: string,
  steamapps: string,
  log: SteamLog,
  now = Date.now(),
): Promise<Omit<FoundDownload, 'storeId' | 'name' | 'coverFile'> | null> {
  const flags = Number(text(app, 'stateflags')) || 0;
  const said = log.states.get(storeId);
  const is = (word: string, flag: number) => (said ? said.has(word) : (flags & flag) !== 0);
  const installed = is('fully installed', INSTALLED);
  const running = is('update running', RUNNING);
  const started = is('update started', STARTED);
  const paused = is('update paused', PAUSED);
  const queued = said?.has('update queued') ?? false;
  if (is('uninstalling', UNINSTALLING) || said?.has('uninstalled')) return null;
  if (installed && !running && !started && !paused && !(queued && said?.has('update required'))) return null;

  const { share, changed } = await shareDone(app, storeId, steamapps, log);
  const moving = now - Math.max(log.lastLine?.getTime() ?? 0, changed) < QUIET_AFTER;

  let status: DownloadStatus = 'stopped';
  if (running && moving) {
    const doing = log.doing.get(storeId);
    status = doing?.has('downloading') ? 'downloading' : doing?.has('committing') || doing?.has('staging') ? 'installing' : 'preparing';
  } else if (paused) status = 'paused';
  else if (queued && moving) status = 'waiting';

  const totalBytes = bytesIn(app, 'bytestodownload');
  const written = bytesIn(app, 'bytesdownloaded');
  const worked = share !== null && totalBytes ? Math.min(totalBytes, Math.round(share * totalBytes)) : null;
  // Steam's own number is only up to date once it has stopped.
  const estimated = worked !== null && (running || written === null);
  const doneBytes = estimated ? worked : written;
  const fresh = status === 'downloading' && log.speed && now - log.speed.at.getTime() < QUIET_AFTER && log.speed.mbps > 0;

  return {
    status,
    update: installed,
    totalBytes,
    doneBytes: totalBytes && doneBytes !== null ? Math.min(totalBytes, doneBytes) : null,
    estimated,
    speed: fresh ? { mbps: log.speed!.mbps, at: log.speed!.at.toISOString() } : null,
  };
}
