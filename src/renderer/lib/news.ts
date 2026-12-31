import { STORE_NAMES, type ReducedGame, type StoreId, type StoreNews } from '../../shared/home';

/** Such as "Steam Winter Sale", or "On sale at GOG" when the store doesn't name its sale. */
export function saleTitle({ store, name }: StoreNews): string {
  const from = STORE_NAMES[store];
  if (!name) return `On sale at ${from}`;
  return name.includes(from) ? name : `${from} ${name}`;
}

/** Such as "4 January", or "today at 18:00" on the last day. */
export function endDay(ends: string, now: Date): string {
  const date = new Date(ends);
  if (date.toDateString() === now.toDateString()) return `today at ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  const sameYear = date.getFullYear() === now.getFullYear() || date.getTime() - now.getTime() < 180 * 24 * 60 * 60 * 1000;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** What the store left out, or how these games were picked, so nobody takes them for the whole sale. */
const ABOUT: Partial<Record<StoreId, string>> = {
  steam: '',
  epic: 'Picked by Epic.',
  gog: 'GOG doesn’t say when these prices end.',
  xbox: 'From Xbox’s most popular PC games.',
};

/** The line beside a sale's title. */
export function saleNote({ store, name, count, games }: StoreNews): string {
  if (!games.length) return '';
  return [count === null ? '' : `${count.toLocaleString('en-GB')} ${count === 1 ? 'game' : 'games'} reduced.`, ABOUT[store], store === 'epic' && name ? 'The sale’s name is from Epic’s list of free games.' : ''].filter(Boolean).join(' ');
}

/** The percentage off, as the stores round it. */
export const percentOff = ({ pence, was }: ReducedGame): number => Math.round(((was - pence) / was) * 100);

/** When the oldest of these was checked, or null if none have been. */
export function newsCheckedAt(news: StoreNews[]): string | null {
  return news.flatMap(({ checkedAt }) => checkedAt ?? []).toSorted()[0] ?? null;
}

/** Why a store has no games to show. */
export function emptyLine({ store, checkedAt, failed }: StoreNews, online: boolean, asking: boolean): string {
  const from = STORE_NAMES[store];
  if (asking) return `Checking ${from}`;
  if (failed) return `${from} couldn’t be reached. Refresh to try again, or open its sale page.`;
  if (checkedAt) return `${from} has no reduced games to show right now.`;
  return online ? `${from} hasn’t been checked yet. Refresh to check it.` : `Aether is Offline, so it can’t check ${from}.`;
}
