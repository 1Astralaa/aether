import type { Wish, WishPrice } from '../../shared/home';
import { money } from './home';

/** The most the engine takes, in pence. */
const HIGHEST = 99_999;

/** Reads a price the owner typed, such as "10", "£9.99" or "9,99", in pence. Null if it isn't one. */
export function readPrice(typed: string): number | null {
  const found = /^£?\s*(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(typed.trim());
  if (!found) return null;
  const pence = Number(found[1]) * 100 + Number((found[2] ?? '').padEnd(2, '0'));
  return pence <= HIGHEST ? pence : null;
}

/** A price as it goes in the field, such as "9.99" or "10". */
export const typedPrice = (pence: number) => (pence % 100 ? (pence / 100).toFixed(2) : String(pence / 100));

export const percentLess = ({ pence, was }: WishPrice) => (was ? Math.round((1 - pence / was) * 100) : 0);

/** Whether it now costs what the owner is waiting for. */
export function isReached({ alert, prices, ownedOn }: Wish): boolean {
  return alert.kind === 'price' && !ownedOn.length && prices[0] !== undefined && prices[0].pence <= alert.pence;
}

/** Such as "£3.50 less than when you added it", or empty if it isn't less. */
export function sinceAdded({ addedPence, prices: [lowest] }: Wish): string {
  if (addedPence === null || !lowest || lowest.pence >= addedPence) return '';
  return `${money(addedPence - lowest.pence)} less than when you added it`;
}

/** What is worth looking at first: at the owner's price, then just cheaper, then reduced, then the rest. The owner's own games go last. */
export function inOrder(wishes: Wish[], justCheaper: number[]): Wish[] {
  const place = (wish: Wish) => {
    if (wish.ownedOn.length) return 4;
    if (isReached(wish)) return 0;
    if (justCheaper.includes(wish.id)) return 1;
    return sinceAdded(wish) || wish.prices[0]?.was ? 2 : 3;
  };
  return wishes.toSorted((a, b) => place(a) - place(b));
}

/** Such as "Get it by today at 16:00 and it’s yours to keep". */
export function freeUntil(ends: string, now: Date): string {
  const date = new Date(ends);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const day = date.toDateString() === now.toDateString() ? 'today' : date.toDateString() === tomorrow.toDateString() ? 'tomorrow' : date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return `Get it by ${day} at ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} and it’s yours to keep`;
}
