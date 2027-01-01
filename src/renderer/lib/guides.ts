import type { GuideCard, GuideList, LibraryGame } from '../../shared/home';
import { dayName } from './home';

/** The longest search the engine takes. */
export const LONGEST_SEARCH = 100;

/** Only Steam has guides, so a game needs a copy from there. */
export const hasGuides = (game: LibraryGame) => game.kind === 'game' && game.stores.includes('steam');

/** Such as "By Wren. Updated 3 December. 94% liked it." */
export const guideLine = ({ author, liked, updated }: GuideCard, now: Date): string =>
  [author && `By ${author}.`, updated && `Updated ${dayName(updated, now)}.`, liked !== null && `${liked}% liked it.`].filter(Boolean).join(' ');

/** What to say instead of a list. Null if there is one. */
export function guidesEmpty(list: GuideList | null, words: string, game: string): string | null {
  if (!list) return 'Asking Steam for guides';
  if (list.connect) return 'Steam only gives guides to connected accounts. Connect yours in Settings, then come back.';
  if (list.problem) return list.problem;
  if (list.guides.length) return null;
  return words ? `Steam found no guides for “${words}”. Try fewer words.` : `No one has written a guide for ${game} yet.`;
}
