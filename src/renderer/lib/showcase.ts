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
  /** What Nimbus does while he says it, unless he's pointing at something. */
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

const isVersion = (update: Version | Fix): update is Version => 'changes' in update;
const smaller = ({ changes }: Version): Line[] => (['improved', 'fixed'] as const).flatMap((kind) => (changes[kind] ?? []).map((text) => ({ kind, text })));
const everything = (one: Version): Line[] => [...(one.changes.new ?? []).map((text) => ({ kind: 'new' as const, text })), ...smaller(one)];
const inShort = (update: Version | Fix): Line => ({ kind: isVersion(update) ? update.changes.new ? 'new' : update.changes.improved ? 'improved' : 'fixed' : update.kind, text: update.summary });

const features = (version: string, tour: TourStep[]): Step[] => tour.map((step) => ({ ...step, version, act: 'look' }));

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
    { title: 'Hi, I’m Nimbus!', say: `You’re now on ${name}. ${shown.length ? 'Come on, I’ll show you what’s new.' : 'It’s only a small update, so I’ll be quick.'}`, act: 'wave' },
    ...inOrder,
    ...(lines.length ? [{ title: shown.length ? 'Also new' : 'Here’s what changed', lines: lines.slice(0, MOST_LINES), more: Math.max(0, lines.length - MOST_LINES), act: 'star' as const, ...(shown.length && { page: 'home' as const }) }] : []),
  ];
}

/** One version again, from the Changelog or News. */
export function replayOf(one: Version): Step[] {
  const lines = [...(one.tour ? smaller(one) : everything(one)), ...(one.fixes ?? []).map(inShort)];
  return [
    { title: 'Hi, I’m Nimbus!', say: `Let’s look at ${one.version}, ${one.name}, again.`, act: 'wave' },
    ...features(one.version, one.tour ?? []),
    ...(lines.length ? [{ title: one.tour ? 'Also new' : 'Here’s what changed', lines: lines.slice(0, MOST_LINES), more: Math.max(0, lines.length - MOST_LINES), act: 'star' as const }] : []),
  ];
}
