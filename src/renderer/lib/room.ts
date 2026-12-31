import type { LibraryGame, ProfileAchievement, Room, ShownAchievement, Trophy, TrophyStart } from '../../shared/home';
import { count, percentUnlocked } from './game';

/** How many achievements fit on the wall. The same as in src-tauri/core/src/profile.rs. */
export const FRAMES = 6;

export type SortShown = 'rarest' | 'newest';

const same = (a: ShownAchievement, b: ShownAchievement) => a.gameId === b.gameId && a.id === b.id;

/** Those with no known share of players, or no date, go last. */
export function sortUnlocked(all: ProfileAchievement[], by: SortShown): ProfileAchievement[] {
  return by === 'rarest' ? all.toSorted((a, b) => (a.rarity ?? 101) - (b.rarity ?? 101)) : all.toSorted((a, b) => (b.unlockedAt ?? '').localeCompare(a.unlockedAt ?? ''));
}

/** What is on the wall: the ones the owner chose, or the rarest until they do. */
export function onWall({ unlocked, shown }: Pick<Room, 'unlocked' | 'shown'>): ProfileAchievement[] {
  if (shown) return shown.flatMap((one) => unlocked.find((other) => same(one, other)) ?? []);
  return sortUnlocked(unlocked, 'rarest').slice(0, FRAMES);
}

/** The wall after putting one up or taking it down. */
export function changeWall(wall: ProfileAchievement[], one: ShownAchievement, up: boolean): ShownAchievement[] {
  const others = wall.filter((other) => !same(other, one));
  return [...others, ...(up ? [one] : [])].slice(0, FRAMES).map(({ gameId, id }) => ({ gameId, id }));
}

/** Achievements with all of these words in their name, description or game. */
export function findUnlocked(all: ProfileAchievement[], query: string): ProfileAchievement[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? all.filter(({ name, description, game }) => words.every((word) => `${name} ${description} ${game}`.toLowerCase().includes(word))) : all;
}

/** The room without anything from games that are hidden or have left the library. */
export function inView(room: Room, games: LibraryGame[]): Room {
  const ids = new Set(games.map(({ id }) => id));
  const here = ({ gameId }: { gameId: string }) => ids.has(gameId);
  return { trophies: room.trophies.filter(here), started: room.started.filter(here), unlocked: room.unlocked.filter(here), shown: room.shown?.filter(here) ?? null };
}

/** The more there was to unlock, the bigger the trophy. */
export function trophySize({ achievements }: Trophy): 'small' | 'medium' | 'large' {
  return achievements >= 50 ? 'large' : achievements >= 20 ? 'medium' : 'small';
}

/** Such as "3 May 2026". */
export function finishedOn({ finished }: Trophy): string {
  return finished ? new Date(finished).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date not known';
}

/** Such as "All 48 unlocked", with what the game has been given since. */
export function trophyLine({ achievements, added }: Trophy): string {
  const all = achievements === 1 ? 'Its only achievement unlocked' : `All ${count(achievements)} unlocked`;
  return added ? `${all}, and ${count(added)} added since` : all;
}

/** Such as "9 of 10, 90%". */
export const startLine = ({ unlocked, total }: TrophyStart) => `${count(unlocked)} of ${count(total)}, ${percentUnlocked(unlocked, total)}%`;

/** What the window in his room shows. */
export function skyAt(now: Date): 'day' | 'evening' | 'night' {
  const hour = now.getHours();
  return hour >= 21 || hour < 6 ? 'night' : hour >= 17 || hour < 8 ? 'evening' : 'day';
}
