import type { StoreId } from '../../shared/home';

/** What happens once the owner presses Uninstall. Only the ones known to ask again say so. */
export function afterUninstall(store: StoreId): string {
  if (store === 'steam') return 'Steam removes it from this PC, and asks you once more first.';
  if (store === 'gog') return 'GOG’s own uninstaller opens and asks you once more.';
  if (store === 'xbox') return 'Windows Settings opens on this game. Press Uninstall there to remove it.';
  return `${store === 'epic' ? 'Epic’s launcher' : 'The Riot Client'} opens and removes it from this PC. It may not ask you again.`;
}
