import { useMemo, useState, type ReactNode } from 'react';
import { STORE_NAMES, type Collection, type CollectionRules, type LibraryGame, type MarkColour, type MarkIcon } from '../../shared/home';
import { gameCount } from '../lib/library';
import { byRules, hasRules, MOST_TAGS, NO_RULES } from '../lib/smart';
import { LIBRARY_IDS } from '../lib/store';
import { commonTags, hasRecord, PLAYED, type GameTags } from '../lib/suggest';
import { tagsFor } from '../lib/tags';
import { EditCollection } from './EditCollection';
import { TagChoices } from './TagChoices';

interface Props {
  collection: Collection;
  /** Every game that isn't hidden. */
  library: LibraryGame[];
  /** Null until they are loaded. */
  tags: GameTags | null;
  now: Date;
  rename: (name: string) => Promise<boolean>;
  mark: (colour: MarkColour | null, icon: MarkIcon | null) => void;
  /** Gives false if they couldn't be saved. */
  setRules: (rules: CollectionRules) => Promise<boolean>;
  remove: () => void;
  done: () => void;
}

const toggled = <T,>(all: T[], one: T) => (all.includes(one) ? all.filter((other) => other !== one) : [...all, one]);

/** Shown above a smart collection's games while the owner chooses its rules. */
export function EditSmart({ collection, library, tags: loadedTags, now, rename, mark, setRules, remove, done }: Props) {
  // Kept here too, so that a second press doesn't wait for the first to be saved.
  const [rules, setHere] = useState(collection.rules ?? NO_RULES);
  const games = useMemo(() => library.filter(({ kind }) => kind === 'game'), [library]);
  const tags = useMemo(() => loadedTags ?? {}, [loadedTags]);
  const common = useMemo(() => commonTags(games, tags), [games, tags]);
  const fits = (change: Partial<CollectionRules> = {}) => byRules(games, { ...rules, ...change }, tags, now).length;

  const choose = async (change: Partial<CollectionRules>) => {
    const next = { ...rules, ...change };
    setHere(next);
    if (!(await setRules(next))) setHere(collection.rules ?? NO_RULES);
  };

  /** A rule's button, with how many games would fit if it was chosen. */
  const chip = (label: string, chosen: boolean, change: Partial<CollectionRules>, count = fits(change), off = false) => (
    <button key={label} type="button" className="chip" aria-pressed={chosen} disabled={off} onClick={() => void choose(change)}>
      {label} {!chosen && <span>{count}</span>}
    </button>
  );
  const installedChip = (label: string, installed: boolean) => chip(label, rules.installed === installed, { installed: rules.installed === installed ? null : installed });
  const tagChip = (id: string) => {
    const chosen = rules.tags.includes(id);
    return chip(tagsFor([id])[0]?.name ?? id, chosen, { tags: toggled(rules.tags, id) }, undefined, !chosen && rules.tags.length >= MOST_TAGS);
  };
  const group = (title: string, buttons: ReactNode) => (
    <div role="group" aria-label={title}>
      <h2>{title}</h2>
      <div>{buttons}</div>
    </div>
  );

  // A chosen store stays, even once it has no games, so that it can be turned off.
  const stores = [...LIBRARY_IDS, 'own' as const].filter((id) => rules.stores.includes(id) || games.some((game) => game.stores.includes(id)));
  // What a rule can't know about is said, so that a missing game isn't a mystery.
  const unknown = [
    rules.played !== null && [games.filter((game) => !hasRecord(game)).length, 'no record of how long you’ve played'] as const,
    rules.tags.length > 0 && loadedTags && [games.filter(({ id }) => !tags[id]).length, 'no tags on this PC yet'] as const,
  ].flatMap((one) => (one && one[0] ? [`${gameCount(one[0])} left out, because there ${one[0] === 1 ? 'is' : 'are'} ${one[1]}.`] : []));
  const fitting = fits();

  return (
    <EditCollection collection={collection} note="Choose your rules. Games that fit all of them go in and out by themselves." rename={rename} mark={mark} remove={remove} done={done}>
      <div className="smart-rules">
        {group('Installed or not', <>{installedChip('Installed', true)}{installedChip('Not installed', false)}</>)}
        {group('How much you’ve played', (Object.keys(PLAYED) as (keyof typeof PLAYED)[]).map((id) => chip(PLAYED[id], rules.played === id, { played: rules.played === id ? null : id })))}
        {/* Choosing another store adds its games, so each counts only its own. */}
        {group('From any of these stores', stores.map((id) => chip(STORE_NAMES[id], rules.stores.includes(id), { stores: toggled(rules.stores, id) }, fits({ stores: [id] }))))}
        {(common.length > 0 || rules.tags.length > 0) && (
          <div>
            <h2>With all of these tags</h2>
            <TagChoices id="smart-tags" common={common} chosen={rules.tags} chip={tagChip} />
          </div>
        )}
      </div>
      <p className="smart-count">
        <span role="status">{hasRules(rules) ? `${gameCount(fitting)} ${fitting === 1 ? 'fits' : 'fit'}.` : 'Choose at least one rule.'}</span> {unknown.join(' ')}
      </p>
    </EditCollection>
  );
}
