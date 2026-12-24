import { STORE_NAMES, type ActivityEntry, type LibraryScan, type StoreId } from '../../shared/home';
import { dayName } from './home';
import { gameCount } from './library';

/** Just the time for today, with the day added for anything older. */
export function activityTime(iso: string, now: Date): string {
  const time = new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = dayName(iso, now);
  return day === 'today' ? time : `${day[0]!.toUpperCase()}${day.slice(1)}, ${time}`;
}

/** The same kind of connection to the same site in the same minute, such as pictures, becomes one line with a count. */
export function groupActivity(activity: ActivityEntry[]): (ActivityEntry & { times: number })[] {
  const groups = new Map<string, ActivityEntry & { times: number }>();
  for (const entry of activity) {
    const key = JSON.stringify([entry.at.slice(0, 16), entry.reason, entry.address, entry.failed]);
    const group = groups.get(key);
    if (group) group.times += 1;
    else groups.set(key, { ...entry, times: 1 });
  }
  return [...groups.values()];
}

/** What to say about one store. `connected` is null until Aether can sign in to stores. */
export function storeStatus(store: StoreId, scan: LibraryScan, connected: StoreId[] | null): string {
  if (connected && !connected.includes(store)) return 'Not connected';
  if (!scan.storesChecked.includes(store)) return `Aether can’t find ${STORE_NAMES[store]} games yet`;
  if (!scan.storesFound.includes(store)) return 'Not found on this PC';
  return `${gameCount(scan.games.filter((game) => game.kind === 'game' && game.stores.includes(store)).length)} installed`;
}
