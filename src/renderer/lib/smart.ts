import type { CollectionRules, LibraryGame, Shelves } from '../../shared/home';
import { byInstalled, byStores } from './library';
import { fitsPlayed, type GameTags } from './suggest';

export const NO_RULES: CollectionRules = { installed: null, played: null, stores: [], tags: [] };

/** The most the engine takes. The same as in src-tauri/src/commands.rs. */
export const MOST_TAGS = 10;

export const hasRules = ({ installed, played, stores, tags }: CollectionRules) => installed !== null || played !== null || stores.length > 0 || tags.length > 0;

/** The games that fit every rule. Apps never do, and with no rules nothing does. */
export function byRules(games: LibraryGame[], rules: CollectionRules, tags: GameTags, now: Date): LibraryGame[] {
  if (!hasRules(rules)) return [];
  const { installed, played, stores } = rules;
  return byStores(byInstalled(games, installed === null ? 'any' : installed ? 'yes' : 'no'), stores).filter(
    (game) => game.kind === 'game' && fitsPlayed(game, played ?? 'any', now) && rules.tags.every((tag) => tags[game.id]?.includes(tag)),
  );
}

/** Puts the games that fit into each smart collection, so that everything else can treat them all the same. */
export function withSmart(shelves: Shelves, games: LibraryGame[], tags: GameTags, now: Date): Shelves {
  if (!shelves.collections.some(({ rules }) => rules)) return shelves;
  return { ...shelves, collections: shelves.collections.map((one) => (one.rules ? { ...one, games: byRules(games, one.rules, tags, now).map(({ id }) => id) } : one)) };
}
