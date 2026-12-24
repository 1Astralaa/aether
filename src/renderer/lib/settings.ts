import { STORE_NAMES, type LibraryScan, type StoreId } from '../../shared/home';
import { dayName } from './home';
import { gameCount } from './library';

/** Just the time for today, with the day added for anything older. */
export function activityTime(iso: string, now: Date): string {
  const time = new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = dayName(iso, now);
  return day === 'today' ? time : `${day[0]!.toUpperCase()}${day.slice(1)}, ${time}`;
}

/** What to say about one store. `connected` is null until Aether can sign in to stores. */
export function storeStatus(store: StoreId, scan: LibraryScan, connected: StoreId[] | null): string {
  if (connected && !connected.includes(store)) return 'Not connected';
  if (!scan.storesChecked.includes(store)) return `Aether can’t find ${STORE_NAMES[store]} games yet`;
  if (!scan.storesFound.includes(store)) return 'Not found on this PC';
  return `${gameCount(scan.games.filter((game) => game.kind === 'game' && game.stores.includes(store)).length)} installed`;
}
