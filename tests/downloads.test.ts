import { appendFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Downloads } from '../src/main/downloads';
import { SteamAdapter } from '../src/main/stores/steam';
import { amountLine, askedFor, estimateLine, finishedLine, finishedTotal, isFor, percent, timeLeft } from '../src/renderer/lib/downloads';
import type { FinishedDownload, GameDownload, LibraryGame } from '../src/shared/home';
import { libraryList, newFolder, write } from './fixtures';

const GB = 1024 ** 3;
const ID = 61;
const LOG = 'logs/content_log.txt';

const two = (n: number) => String(n).padStart(2, '0');
/** A line as Steam writes it, in the PC's own time. */
const line = (said: string, secondsAgo = 0) => {
  const at = new Date(Date.now() - secondsAgo * 1000);
  return `[${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}] ${said}\r\n`;
};

const record = (flags: number, over: Record<string, string> = {}, parts = [{ id: 62, size: 3 * GB }, { id: 63, size: GB }]) => {
  const values = { appid: String(ID), name: 'Test download', StateFlags: String(flags), BytesToDownload: String(2 * GB), BytesDownloaded: '0', ...over };
  const staged = parts.map(({ id, size }) => `"${id}"\n{\n"manifest"\t\t"9${id}"\n"size"\t\t"${size}"\n}\n`).join('');
  return `"AppState"\n{\n${Object.entries(values).map(([key, value]) => `"${key}"\t\t"${value}"\n`).join('')}"StagedDepots"\n{\n${staged}}\n}\n`;
};

const pieces = (count: number, mark = 'MO42') => Buffer.concat([Buffer.from(mark), Buffer.alloc(20 + 24 * count)]);
const partFile = (id: number) => `steamapps/downloading/state_${ID}_${id}.patch`;

const RUNNING = `AppID ${ID} state changed : Update Required,Update Queued,Update Running,Update Started,`;
const GOING = [RUNNING, `AppID ${ID} App update changed : Running Update,Downloading,Staging,`, 'Downloading 100 chunks for depot 62 (962)'];

async function steamWith({ manifest = record(1026), log = GOING.map((said) => line(said)).join('') }: { manifest?: string; log?: string } = {}) {
  const folder = await newFolder();
  await write(folder, 'steamapps/libraryfolders.vdf', libraryList([folder]));
  await write(folder, `steamapps/appmanifest_${ID}.acf`, manifest);
  if (log) await write(folder, LOG, log);
  return { folder, steam: new SteamAdapter(async () => folder) };
}

describe('Steam downloads', () => {
  it('works out progress from finished pieces, and follows it as it moves', async () => {
    const { folder, steam } = await steamWith();
    await write(folder, partFile(62), pieces(50));
    await write(folder, partFile(63), pieces(0));
    expect(await steam.downloads()).toEqual([
      { storeId: '61', name: 'Test download', status: 'downloading', update: false, totalBytes: 2 * GB, doneBytes: 0.75 * GB, estimated: true, speed: null, coverFile: null },
    ]);

    await write(folder, partFile(62), pieces(100));
    // The last line isn't finished yet, so it waits for the rest.
    await appendFile(path.join(folder, LOG), line('Downloading 10 chunks for depot 63 (963)') + line('Current download rate: 221.582 Mbps') + '[2026-');
    await write(folder, partFile(63), pieces(5));
    expect(await steam.downloads()).toMatchObject([{ doneBytes: 1.75 * GB, speed: { mbps: 221.582 } }]);
  });

  it('says the amount isn’t known instead of guessing', async () => {
    const unknown = [{ status: 'downloading', totalBytes: 2 * GB, doneBytes: null, estimated: false }];
    const { folder, steam } = await steamWith();
    expect(await steam.downloads()).toMatchObject(unknown);
    await write(folder, partFile(62), pieces(50, 'NEW!'));
    expect(await steam.downloads()).toMatchObject(unknown);
    // More pieces than Steam said there are.
    await write(folder, partFile(62), pieces(101));
    expect(await steam.downloads()).toMatchObject(unknown);
  });

  it('uses Steam’s own number once it is paused', async () => {
    const log = line(RUNNING, 60) + line(`AppID ${ID} state changed : Update Required,Update Paused,Update Started, (Paused)`, 50);
    const { folder, steam } = await steamWith({ log, manifest: record(1538, { BytesDownloaded: String(GB) }) });
    await write(folder, partFile(62), pieces(5));
    expect(await steam.downloads()).toMatchObject([{ status: 'paused', doneBytes: GB, estimated: false, speed: null }]);
  });

  it('doesn’t call it downloading when Steam has gone quiet, or show an old speed', async () => {
    const { steam } = await steamWith({ log: [...GOING, 'Current download rate: 50.000 Mbps'].map((said) => line(said, 600)).join('') });
    expect(await steam.downloads()).toMatchObject([{ status: 'stopped', speed: null }]);
  });

  it('tells waiting, getting ready and installing apart', async () => {
    const { folder, steam } = await steamWith({ log: line(`AppID ${ID} state changed : Update Required,Update Queued,`) });
    const next = async (...said: string[]) => {
      await appendFile(path.join(folder, LOG), said.map((words) => line(words)).join(''));
      return (await steam.downloads())[0]?.status;
    };
    expect((await steam.downloads())[0]?.status).toBe('waiting');
    expect(await next(RUNNING, `AppID ${ID} App update changed : Running Update,Preallocating,`)).toBe('preparing');
    // Workshop items use the game's id too, but aren't the game.
    expect(await next(GOING[1]!, `AppID ${ID} Workshop update changed : None`)).toBe('downloading');
    expect(await next(`AppID ${ID} App update changed : Running Update,Committing,`)).toBe('installing');
    expect(await next(`AppID ${ID} state changed : Fully Installed,`)).toBeUndefined();
  });

  it('works from the record alone when there is no log', async () => {
    expect(await (await steamWith({ log: '', manifest: record(1538) })).steam.downloads()).toMatchObject([{ status: 'paused', update: false }]);
    // Installed, and installed with an update that hasn't started.
    for (const flags of [4, 6]) expect(await (await steamWith({ log: '', manifest: record(flags) })).steam.downloads()).toEqual([]);
    expect(await (await steamWith({ log: '', manifest: record(1542) })).steam.downloads()).toMatchObject([{ update: true }]);
  });

  it('leaves out Steam’s tools', async () => {
    expect(await (await steamWith({ manifest: record(1026, { name: 'Steamworks Common Redistributables' }) })).steam.downloads()).toEqual([]);
  });

  it('keeps the last look while Steam is writing its file', async () => {
    const { folder, steam } = await steamWith();
    const before = await steam.downloads();
    await write(folder, `steamapps/appmanifest_${ID}.acf`, record(1026).slice(0, 60));
    expect(await steam.downloads()).toEqual(before);
  });

  it('starts again when Steam starts a new log', async () => {
    const { folder, steam } = await steamWith();
    await steam.downloads();
    await write(folder, LOG, line(`AppID ${ID} state changed : Fully Installed,`));
    expect(await steam.downloads()).toEqual([]);
  });
});

describe('Downloads', () => {
  it('puts the active one first, and only opens the store’s own page', async () => {
    const opened: string[] = [];
    const base = { update: false, totalBytes: 1, doneBytes: null, estimated: false, speed: null };
    const downloads = new Downloads(
      [
        {
          id: 'steam',
          scan: async () => ({ found: true, games: [], problems: [] }),
          launchAddress: () => '',
          downloadsAddress: 'steam://open/downloads',
          downloads: async () => [
            { ...base, storeId: '1', name: 'A', status: 'paused', coverFile: null },
            { ...base, storeId: '2', name: 'B', status: 'downloading', coverFile: '/pictures/b.jpg' },
          ],
        },
        { id: 'gog', scan: async () => ({ found: false, games: [], problems: [] }), launchAddress: () => '', downloads: async () => Promise.reject(new Error('no')) },
      ],
      async (address) => void opened.push(address),
    );
    const found = await downloads.get();
    expect(found.map(({ id }) => id)).toEqual(['steam:2', 'steam:1']);
    expect(downloads.artFile(found[0]!.cover!)).toBe('/pictures/b.jpg');
    expect(downloads.artFile('aether-art://steam/1/cover')).toBeNull();
    expect((await downloads.openPage('steam')).ok).toBe(true);
    expect((await downloads.openPage('gog')).ok).toBe(false);
    expect(opened).toEqual(['steam://open/downloads']);
  });
});

describe('download wording', () => {
  const download: GameDownload = {
    id: 'steam:1', name: 'Test', cover: null, store: 'steam', status: 'downloading', update: false,
    totalBytes: 10 * GB, doneBytes: 4 * GB, estimated: true, speed: { mbps: 100, at: new Date().toISOString() },
  };
  it('marks estimates, and never says 100% early', () => {
    expect(amountLine(download)).toBe('About 4.0 GB of 10.0 GB');
    expect(amountLine({ ...download, estimated: false })).toBe('4.0 GB of 10.0 GB');
    expect(amountLine({ ...download, doneBytes: null })).toBe('10.0 GB in total');
    expect(percent(download)).toBe(40);
    expect(percent({ ...download, doneBytes: 10 * GB })).toBe(99);
    expect(percent({ ...download, doneBytes: null })).toBeNull();
  });
  it('only gives a time left when it can be worked out', () => {
    expect(timeLeft(download)).toBe('About 9 min');
    expect(timeLeft({ ...download, speed: null })).toBeNull();
    expect(timeLeft({ ...download, doneBytes: null })).toBeNull();
  });
  it('says which numbers are Aether’s own', () => {
    expect(estimateLine(download)).toBe('The amount and time left are Aether’s estimate from how much Steam has written. Steam records its speed about once a minute.');
    expect(estimateLine({ ...download, speed: null })).toBe('The amount is Aether’s estimate from how much Steam has written.');
    expect(estimateLine({ ...download, store: 'epic' })).toBe('The amount, speed and time left are Aether’s estimate from what is in the game’s folder.');
  });
  it('matches a game the owner asked for to its download, even when another store’s copy comes first', () => {
    const game: LibraryGame = {
      id: 'epic:one', name: 'Test', kind: 'game', cover: null, hero: null, stores: ['epic', 'steam'], installed: false, installedFrom: [], sizeBytes: null,
      minutesPlayed: null, minutesTwoWeeks: null, minutesThisWeek: null, lastPlayed: null,
    };
    expect(askedFor(game).store).toBe('steam');
    expect(isFor(askedFor(game), download)).toBe(true);
    expect(isFor(askedFor(game), { ...download, name: 'Another' })).toBe(false);
  });
});

describe('what finished today', () => {
  const one: FinishedDownload = { id: 'steam:61', name: 'Test download', cover: null, store: 'steam', update: false, totalBytes: 2 * GB, finishedAt: new Date(2026, 11, 31, 9, 5).toISOString() };

  it('says what was done, when and how large it was, if the store said', () => {
    expect(finishedLine(one)).toBe('Installed at 09:05, 2.0 GB');
    expect(finishedLine({ ...one, update: true, totalBytes: null })).toBe('Updated at 09:05');
  });

  it('adds the sizes up only when it has all of them', () => {
    expect(finishedTotal([one])).toBe('1 download, 2.0 GB');
    expect(finishedTotal([one, { ...one, totalBytes: GB / 2 }])).toBe('2 downloads, 2.5 GB');
    expect(finishedTotal([one, { ...one, totalBytes: null }])).toBe('2 downloads');
  });
});
