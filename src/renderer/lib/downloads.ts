import { useEffect, useRef, useState } from 'react';
import { STORE_NAMES, type AetherBridge, type FinishedDownload, type GameDownload, type LibraryGame, type StoreId } from '../../shared/home';
import { duration } from './home';
import { sizeLine } from './library';

const WHILE_DOWNLOADING = 2000;
const WHILE_QUIET = 5000;
const FINISHED_EVERY = 10_000;

/** A game the owner pressed Install for, until its store starts downloading it. */
export interface AskedFor {
  id: string;
  name: string;
  cover: string | null;
  store: StoreId;
}

/** Only Steam says what the owner has without it being installed, so it comes first when there is a choice. */
export const askedFor = ({ id, name, cover, stores }: LibraryGame): AskedFor => ({ id, name, cover, store: stores.includes('steam') ? 'steam' : stores[0]! });

/** A game's id comes from its first copy, which may be from another store than its download. */
export const isFor = ({ id, name, store }: AskedFor, download: Pick<GameDownload, 'id' | 'name' | 'store'>) => download.id === id || (download.store === store && download.name === name);

/** Looks for downloads every few seconds while the window can be seen, or while `waiting` for one to start. `ended` gets any that have gone since the last look. */
export function useDownloads(bridge: AetherBridge, ended: (downloads: GameDownload[]) => Promise<void>, waiting: boolean): GameDownload[] {
  const [downloads, setDownloads] = useState<GameDownload[]>([]);
  const latest = useRef(ended);
  useEffect(() => {
    latest.current = ended;
  });
  // The store's window can cover Aether completely while it asks where to put a game.
  const alwaysLook = useRef(waiting);
  const lookNow = useRef(() => {});
  useEffect(() => {
    alwaysLook.current = waiting;
    if (waiting) lookNow.current();
  }, [waiting]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current = true;
    let before: GameDownload[] = [];
    const look = async () => {
      clearTimeout(timer);
      if (document.hidden && !alwaysLook.current) return;
      try {
        const found = await bridge.getDownloads();
        if (!current) return;
        const gone = before.filter(({ id }) => !found.some((download) => download.id === id));
        if (found.length || before.length) setDownloads(found);
        before = found;
        if (gone.length) latest.current(gone).catch(() => {});
      } catch {
        // Keep showing the last look and try again.
      }
      clearTimeout(timer);
      if (current) timer = setTimeout(look, before.length || alwaysLook.current ? WHILE_DOWNLOADING : WHILE_QUIET);
    };
    void look();
    lookNow.current = look;
    document.addEventListener('visibilitychange', look);
    return () => {
      current = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
      setDownloads([]);
    };
  }, [bridge]);

  return downloads;
}

/** What finished today, while the page that lists it is open. It looks again as soon as a download leaves `downloads`. */
export function useFinished(bridge: AetherBridge, downloads: GameDownload[]): FinishedDownload[] {
  const [finished, setFinished] = useState<FinishedDownload[]>([]);
  const going = downloads.map(({ id }) => id).join();
  useEffect(() => {
    let current = true;
    const look = async () => {
      if (document.hidden) return;
      try {
        const found = (await bridge.getFinishedDownloads?.()) ?? [];
        if (current) setFinished(found);
      } catch {
        // Keep showing the last look and try again.
      }
    };
    void look();
    const timer = setInterval(look, FINISHED_EVERY);
    document.addEventListener('visibilitychange', look);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [bridge, going]);
  return finished;
}

/** Such as "Updated at 21:40, 1.2 GB". */
export function finishedLine({ update, totalBytes, finishedAt }: FinishedDownload): string {
  const time = new Date(finishedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${update ? 'Updated' : 'Installed'} at ${time}${totalBytes === null ? '' : `, ${sizeLine(totalBytes)}`}`;
}

/** Such as "3 downloads, 4.2 GB". Leaves the size out if a store didn't give one. */
export function finishedTotal(finished: FinishedDownload[]): string {
  const count = `${finished.length} ${finished.length === 1 ? 'download' : 'downloads'}`;
  return finished.some(({ totalBytes }) => totalBytes === null) ? count : `${count}, ${sizeLine(finished.reduce((sum, { totalBytes }) => sum + totalBytes!, 0))}`;
}

/** Whole per cent, or null if it isn't known. Only a finished download is 100%, and those leave the list. */
export function percent({ totalBytes, doneBytes }: GameDownload): number | null {
  return totalBytes && doneBytes !== null ? Math.min(99, Math.floor((doneBytes / totalBytes) * 100)) : null;
}

export function statusLine({ status, update, store }: GameDownload): string {
  switch (status) {
    case 'downloading':
      return update ? 'Updating' : 'Downloading';
    case 'preparing':
      return 'Getting ready';
    case 'installing':
      return 'Installing';
    case 'paused':
      return 'Paused';
    case 'waiting':
      return `Waiting in ${STORE_NAMES[store]}’s queue`;
    case 'stopped':
      return 'Not downloading at the moment';
  }
}

/** Such as "About 12.4 GB of 68.0 GB". */
export function amountLine({ totalBytes, doneBytes, estimated }: GameDownload): string {
  if (totalBytes === null) return 'Size not known yet';
  if (doneBytes === null) return `${sizeLine(totalBytes)} in total`;
  return `${estimated ? 'About ' : ''}${sizeLine(doneBytes)} of ${sizeLine(totalBytes)}`;
}

/** Says which of the numbers are Aether's own. Epic doesn't write down its speed, so that is one of them too. */
export function estimateLine(download: GameDownload): string {
  const { store, estimated, speed } = download;
  const ours = [estimated && 'amount', speed && store !== 'steam' && 'speed', timeLeft(download) && 'time left'].filter((one) => typeof one === 'string');
  const list = ours.length > 1 ? `${ours.slice(0, -1).join(', ')} and ${ours.at(-1)} are` : `${ours[0]} is`;
  const from = estimated ? ` from ${store === 'steam' ? 'how much Steam has written' : 'what is in the game’s folder'}` : '';
  return `The ${list} Aether’s estimate${from}.${speed && store === 'steam' ? ' Steam records its speed about once a minute.' : ''}`;
}

export const speedLine = (mbps: number) => `${mbps < 10 ? mbps.toFixed(1) : Math.round(mbps)} Mbps`;

/** Aether's own estimate, from the amount left and the last speed. Null if either isn't known. */
export function timeLeft({ totalBytes, doneBytes, speed }: GameDownload): string | null {
  if (totalBytes === null || doneBytes === null || !speed) return null;
  const minutes = ((totalBytes - doneBytes) * 8) / (speed.mbps * 1_000_000) / 60;
  return minutes < 1 ? 'Under a minute' : `About ${duration(minutes)}`;
}
