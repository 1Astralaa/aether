import type { GameDetails, LibraryGame } from '../../shared/home';
import { count, dayLabel, percentUnlocked, timePlayed } from './game';
import { sizeLine, type GameProgress } from './library';
import { onlyTimed } from './timed';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Size {
  width: number;
  height: number;
}

/** Between a quick look and its cover, and the least between it and the edge of the window. */
const GAP = 12;

/** Where a quick look's top left corner goes: to the right of the cover, or the left if there is no room. In a list it goes below, or above, so that it doesn't hide the game's name. */
export function placeLook(cover: Box, look: Size, page: Size, inList: boolean): { left: number; top: number } {
  const within = (at: number, size: number, all: number) => Math.max(GAP, Math.min(at, all - size - GAP));
  const after = (start: number, end: number, size: number, all: number) => (end + GAP + size + GAP <= all ? end + GAP : start - GAP - size);
  return inList
    ? { left: within(cover.left, look.width, page.width), top: within(after(cover.top, cover.bottom, look.height, page.height), look.height, page.height) }
    : { left: within(after(cover.left, cover.right, look.width, page.width), look.width, page.width), top: within(cover.top, look.height, page.height) };
}

export const timeLabel = (game: LibraryGame) => (game.kind === 'app' ? 'Time used' : onlyTimed(game) ? 'Timed by Aether' : 'Time played');

export const timeLine = ({ minutesPlayed }: LibraryGame) => (minutesPlayed === null ? 'Not recorded' : minutesPlayed ? timePlayed(minutesPlayed) : 'None');

/** What a quick look says about achievements. Without `share` there is nothing to draw a bar for. */
export function unlockedLine(game: LibraryGame, progress: GameProgress | null): { text: string; share?: number } {
  const known = progress?.get(game.id);
  if (known) return { text: `${count(known.unlocked)} of ${count(known.total)}`, share: percentUnlocked(known.unlocked, known.total) };
  return { text: progress ? 'None saved on this PC' : 'Checking…' };
}

/** One side of a comparison. Without `amount` there is no bar. */
export interface Side {
  text: string;
  amount?: number;
}

export interface Measure {
  name: string;
  sides: [Side, Side];
}

const sizeSide = (game: LibraryGame, details: GameDetails | null): Side => {
  if (game.installed) return { text: sizeLine(game.sizeBytes), amount: game.sizeBytes ?? undefined };
  if (!details) return { text: 'Checking…' };
  return details.installSize ? { text: `About ${sizeLine(details.installSize.bytes)} once installed`, amount: details.installSize.bytes } : { text: 'Not known' };
};

const achievementSide = (details: GameDetails | null): Side => {
  if (!details) return { text: 'Checking…' };
  const all = details.achievements ?? [];
  if (!all.length) return { text: details.problem ? 'Couldn’t be read' : details.achievements ? 'None in this game' : 'None saved on this PC' };
  const unlocked = all.filter((one) => one.unlocked).length;
  const share = percentUnlocked(unlocked, all.length);
  return { text: `${count(unlocked)} of ${count(all.length)}, ${share}%`, amount: share };
};

/** Two games side by side. Details are null until they are loaded. */
export function compare(games: [LibraryGame, LibraryGame], details: [GameDetails | null, GameDetails | null], now: Date): Measure[] {
  const [one, two] = games;
  const both = (side: (game: LibraryGame, details: GameDetails | null) => Side): [Side, Side] => [side(one, details[0]), side(two, details[1])];
  return [
    { name: 'Time played', sides: both((game) => ({ text: onlyTimed(game) ? `${timeLine(game)}, timed by Aether` : timeLine(game), amount: game.minutesPlayed ?? undefined })) },
    { name: 'Last played', sides: both((game) => ({ text: game.lastPlayed ? dayLabel(game.lastPlayed, now) : game.minutesPlayed === 0 ? 'Not yet' : 'Not recorded' })) },
    { name: 'Size', sides: both(sizeSide) },
    { name: 'Achievements', sides: both((_, details) => achievementSide(details)) },
  ];
}

/** How long each side's bar is, out of 100. Achievements are already out of 100, and for the rest the larger one is full. */
export function bars({ name, sides }: Measure): [number | null, number | null] {
  const most = name === 'Achievements' ? 100 : Math.max(...sides.map(({ amount }) => amount ?? 0));
  const length = ({ amount }: Side) => (amount === undefined ? null : most ? Math.round((amount / most) * 100) : 0);
  return [length(sides[0]), length(sides[1])];
}
