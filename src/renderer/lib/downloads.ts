import { useEffect, useRef, useState } from 'react';
import { STORE_NAMES, type AetherBridge, type GameDownload } from '../../shared/home';
import { duration } from './home';
import { sizeLine } from './library';

const WHILE_DOWNLOADING = 2000;
const WHILE_QUIET = 5000;

/** Looks for downloads every few seconds while the window can be seen. `ended` gets any that have gone since the last look. */
export function useDownloads(bridge: AetherBridge, ended: (downloads: GameDownload[]) => Promise<void>): GameDownload[] {
  const [downloads, setDownloads] = useState<GameDownload[]>([]);
  const latest = useRef(ended);
  useEffect(() => {
    latest.current = ended;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current = true;
    let before: GameDownload[] = [];
    const look = async () => {
      clearTimeout(timer);
      if (document.hidden) return;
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
      if (current) timer = setTimeout(look, before.length ? WHILE_DOWNLOADING : WHILE_QUIET);
    };
    void look();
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

export const speedLine = (mbps: number) => `${mbps < 10 ? mbps.toFixed(1) : Math.round(mbps)} Mbps`;

/** Aether's own estimate, from the amount left and the last speed. Null if either isn't known. */
export function timeLeft({ totalBytes, doneBytes, speed }: GameDownload): string | null {
  if (totalBytes === null || doneBytes === null || !speed) return null;
  const minutes = ((totalBytes - doneBytes) * 8) / (speed.mbps * 1_000_000) / 60;
  return minutes < 1 ? 'Under a minute' : `About ${duration(minutes)}`;
}
