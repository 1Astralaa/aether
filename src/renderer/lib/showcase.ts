import type { PageId } from '../pages/pages';
import { type ChangeKind, type Fix, type TourStep, type Version } from './changelog';
import type { Act } from './mascot';

/** One line of a list of smaller changes. */
export interface Line {
  kind: ChangeKind;
  text: string;
}

/** One thing Nimbus says. */
export interface Step extends Partial<Pick<TourStep, 'settings' | 'point'>> {
  title: string;
  say?: string;
  /** The version it's about, such as "v0.44". */
  version?: string;
  lines?: Line[];
  /** How many updates were left out of `lines`. */
  more?: number;
  page?: PageId;
  /** What Nimbus does meanwhile. */
  act: Act;
}

/** The most features shown at once, however many updates were missed. */
export const MOST_FEATURES = 5;
export const MOST_LINES = 4;

const numbers = (version: string) => [...version.replace(/^v/, '').split('.').map(Number), 0, 0].slice(0, 3);

/** Whether `a` came out after `b`. "v0.47" and "v0.47.0" are the same. */
export function isNewer(a: string, b: string): boolean {
  const [left, right] = [numbers(a), numbers(b)];
  const at = left.findIndex((number, index) => number !== right[index]);
  return at >= 0 && left[at]! > right[at]!;
}

const ACTS: Act[] = ['look', 'star'];
const isVersion = (update: Version | Fix): update is Version => 'changes' in update;
const smaller = ({ changes }: Version): Line[] => (['improved', 'fixed'] as const).flatMap((kind) => (changes[kind] ?? []).map((text) => ({ kind, text })));
const everything = (one: Version): Line[] => [...(one.changes.new ?? []).map((text) => ({ kind: 'new' as const, text })), ...smaller(one)];
const inShort = (update: Version | Fix): Line => ({ kind: isVersion(update) ? update.changes.new ? 'new' : update.changes.improved ? 'improved' : 'fixed' : update.kind, text: update.summary });

const features = (version: string, tour: TourStep[]): Step[] => tour.map((step) => ({ ...step, version, act: 'look' }));
const inTurn = (steps: Step[]): Step[] => steps.map((step, index) => ({ ...step, act: ACTS[index % ACTS.length]! }));

/**
 * What Nimbus shows after an update: an introduction, how to use each new feature, then a short list of anything smaller.
 * `seen` is the last version whose news the owner has seen. Null if nothing is newer.
 */
export function showcaseSince(seen: string, versions: Version[]): Step[] | null {
  const missed = versions.flatMap((one): (Version | Fix)[] => [one, ...(one.fixes ?? [])]).filter(({ version }) => isNewer(version, seen)).toReversed();
  const newest = missed[0];
  if (!newest) return null;

  // All of the newest version's, and the main one from each before it.
  const toured = missed.filter(isVersion).filter(({ tour }) => tour);
  const shown = toured.flatMap(({ version, tour }, index) => features(version, index ? tour!.slice(0, 1) : tour!)).slice(0, MOST_FEATURES);
  // Oldest first, so that it ends with the version that is running.
  const inOrder = toured.toReversed().flatMap(({ version }) => shown.filter((step) => step.version === version));
  const isShown = ({ version }: Version | Fix) => shown.some((step) => step.version === version);

  const only = missed.length === 1;
  const lines = missed.flatMap((update, index): Line[] => {
    if (!isVersion(update)) return [inShort(update)];
    if (isShown(update)) return index === 0 ? smaller(update) : [];
    return only ? everything(update) : [inShort(update)];
  });
  const name = isVersion(newest) ? `${newest.version}, ${newest.name}` : newest.version;
  return [
    { title: 'Hi, I’m Nimbus!', say: `Aether has updated to ${name}. ${shown.length ? 'Let me show you what’s new.' : 'It’s a small one, so this won’t take long.'}`, act: 'wave' },
    ...inTurn(inOrder),
    ...(lines.length ? [{ title: shown.length ? 'Also new' : 'Here’s what changed', lines: lines.slice(0, MOST_LINES), more: Math.max(0, lines.length - MOST_LINES), act: 'sit' as const, ...(shown.length && { page: 'home' as const }) }] : []),
  ];
}

/** One version again, from the Changelog or News. */
export function replayOf(one: Version): Step[] {
  const lines = [...(one.tour ? smaller(one) : everything(one)), ...(one.fixes ?? []).map(inShort)];
  return [
    { title: 'Hi, I’m Nimbus!', say: `Here’s ${one.version}, ${one.name}. ${one.summary}`, act: 'wave' },
    ...inTurn(features(one.version, one.tour ?? [])),
    ...(lines.length ? [{ title: one.tour ? 'Also new' : 'Here’s what changed', lines: lines.slice(0, MOST_LINES), more: Math.max(0, lines.length - MOST_LINES), act: 'sit' as const }] : []),
  ];
}

/** A part of the window, in pixels from its top left. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Spot {
  x: number;
  y: number;
  /** Where Nimbus stands along the top of the card, from 0 to 1. */
  at: number;
}

/** How much room Nimbus needs on top of the card. */
export const NIMBUS = 112;
/** How far in from each side of the card Nimbus stays. The styles for .showcase have the same. */
export const INSET = 64;
const GAP = 14;
const EDGE = 24;

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

/** Beside what Nimbus is pointing at, so that neither covers it. With nothing to point at, in the middle, or out of the way in the corner. */
export function spotFor(target: Box | null, card: { width: number; height: number }, room: { width: number; height: number }, corner: boolean): Spot {
  const right = Math.max(0, room.width - card.width - EDGE);
  const bottom = Math.max(0, room.height - card.height - EDGE);
  if (target) {
    const middle = target.x + target.width / 2;
    const x = between(Math.min(EDGE, right), middle - card.width / 2, right);
    const at = between(0, (middle - x - INSET) / (card.width - 2 * INSET), 1);
    const below = target.y + target.height + GAP + NIMBUS;
    if (below <= bottom) return { x, y: below, at };
    const above = target.y - GAP - card.height;
    if (above >= NIMBUS) return { x, y: above, at };
  }
  if (target || corner) return { x: right, y: bottom, at: 0.5 };
  return { x: Math.max(0, (room.width - card.width) / 2), y: between(0, (room.height - card.height + NIMBUS) / 2, bottom), at: 0.5 };
}
