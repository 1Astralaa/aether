import { STORE_NAMES, type ActivityEntry, type LibraryScan, type StoreAccount, type UpdateState } from '../../shared/home';
import { dayName, timeLine } from './home';
import { gameCount } from './library';

/** Just the time for today, with the day added for anything older. */
export function activityTime(iso: string, now: Date): string {
  const time = new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = dayName(iso, now);
  return day === 'today' ? time : `${day[0]!.toUpperCase()}${day.slice(1)}, ${time}`;
}

/** Matches the reason in src-tauri/core/src/update.rs. */
const UPDATE_CHECK = 'Checked for an update to Aether';

/**
 * The same kind of connection to the same site in the same minute, such as pictures, becomes one line with a count.
 * Update checks happen all day, so each day of those becomes one line.
 */
export function groupActivity(activity: ActivityEntry[]): (ActivityEntry & { times: number })[] {
  const groups = new Map<string, ActivityEntry & { times: number }>();
  for (const entry of activity) {
    const key = JSON.stringify([entry.at.slice(0, entry.reason === UPDATE_CHECK ? 10 : 16), entry.reason, entry.address, entry.failed]);
    const group = groups.get(key);
    if (group) group.times += 1;
    else groups.set(key, { ...entry, times: 1 });
  }
  return [...groups.values()];
}

/** What to say about one store. */
export function storeStatus({ store, state, checkedAt }: StoreAccount, scan: LibraryScan, now: Date): string {
  if (state === 'hidden') return 'Disconnected, so its games are hidden';
  const games = scan.games.filter((game) => game.kind === 'game' && game.stores.includes(store));
  const installed = games.filter((game) => game.installedFrom.includes(store)).length;
  if (state === 'connected') return `${gameCount(games.length)}, ${installed} installed. ${checkedAt ? `Checked ${timeLine(checkedAt, now)}.` : ''}`.trim();
  if (!scan.storesChecked.includes(store)) return `Aether can’t find ${STORE_NAMES[store]} games yet`;
  if (!scan.storesFound.includes(store)) return 'Not found on this PC';
  return `${gameCount(installed)} installed`;
}

/** What to say about Aether's own version. */
export function updateLine({ possible, build, available, checkedAt, retryAt, problem }: UpdateState, now: Date): string {
  if (!possible) return 'This copy wasn’t built by GitHub, so it can’t update itself.';
  const parts = [`Build ${build}.`];
  if (problem) parts.push(problem);
  if (retryAt) parts.push(`Aether will check again by itself ${timeLine(retryAt, now)}.`);
  if (available) parts.push(`${available} is ready to install.`);
  else if (!problem) parts.push(checkedAt ? 'Up to date.' : 'Not checked yet.');
  return parts.join(' ');
}

/** When GitHub last answered. */
export function lastCheckedLine({ checkedAt }: UpdateState, now: Date): string {
  return `Last checked: ${checkedAt ? timeLine(checkedAt, now) : 'not since Aether opened'}`;
}
