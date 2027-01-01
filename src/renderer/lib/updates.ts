import { createContext, useEffect, useMemo, useState } from 'react';
import { STORE_NAMES, type AetherBridge, type GameDownload, type LibraryGame, type StoreId, type WaitingUpdate } from '../../shared/home';

const LOOK_EVERY = 10_000;

/** What is known about a game's update. */
export interface GameUpdate {
  /** The stores whose copy on this PC has one. */
  stores: StoreId[];
  /** Whether a store is putting it in now. */
  going: boolean;
}

export type GameUpdates = ReadonlyMap<string, GameUpdate>;

/** Each game with an update waiting, by its id. */
export const UpdatesNow = createContext<GameUpdates>(new Map());

/** Puts each game's copies together, with whether a store has started. */
export function gameUpdates(waiting: WaitingUpdate[], downloads: Pick<GameDownload, 'id' | 'status' | 'store'>[]): GameUpdates {
  const updates = new Map<string, GameUpdate>();
  for (const { id, store } of waiting) {
    const before = updates.get(id);
    // A joined game can have the id of another store's copy.
    const going = downloads.some((download) => download.id === id && download.store === store && download.status !== 'paused' && download.status !== 'stopped');
    updates.set(id, { stores: [...(before?.stores ?? []), store], going: going || (before?.going ?? false) });
  }
  return updates;
}

/** Looks for waiting updates while the window can be seen, and again as soon as a download starts or ends. */
export function useUpdates(bridge: AetherBridge, downloads: GameDownload[], scannedAt: string | undefined): GameUpdates {
  const [waiting, setWaiting] = useState<WaitingUpdate[]>([]);
  const going = downloads.map(({ id, status }) => `${id} ${status}`).join();
  useEffect(() => {
    let current = true;
    const look = async () => {
      if (document.hidden) return;
      try {
        const found = (await bridge.getWaitingUpdates?.()) ?? [];
        if (current) setWaiting((before) => (JSON.stringify(before) === JSON.stringify(found) ? before : found));
      } catch {
        // Keep showing the last look and try again.
      }
    };
    void look();
    const timer = setInterval(look, LOOK_EVERY);
    document.addEventListener('visibilitychange', look);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [bridge, going, scannedAt]);
  // The downloads are new every 2 seconds, but the cards only need drawing again when one starts, stops or ends.
  return useMemo(() => gameUpdates(waiting, downloads), [waiting, going]);
}

/** Such as "Update needed", or "Update needed on Epic" if another copy could be played. */
export function updateLine({ stores, going }: GameUpdate, game: Pick<LibraryGame, 'installedFrom'>): string {
  if (going) return 'Updating now';
  return game.installedFrom.length > 1 ? `Update needed on ${list(stores)}` : 'Update needed';
}

/** What the update means for playing the game. */
export function updateNote({ stores, going }: GameUpdate, { kind, installedFrom }: Pick<LibraryGame, 'kind' | 'installedFrom'>): string {
  const [press, use] = kind === 'app' ? ['Open', 'open'] : ['Play', 'play'];
  const many = stores.length > 1;
  if (going) return `${list(stores)} ${many ? 'are' : 'is'} updating this ${kind}. You can ${use} it once that’s done.`;
  const when = installedFrom.length > 1 ? `If you ${use} ${many ? 'either' : 'that'} copy` : `When you press ${press}`;
  return `${list(stores)} ${many ? 'have' : 'has'} an update for this ${kind}. ${when}, it’s updated first, so it can take a while to start.`;
}

const list = (stores: StoreId[]) => new Intl.ListFormat('en-GB').format(stores.map((id) => STORE_NAMES[id]));
