import { useState, type ReactNode } from 'react';
import { TAG_GROUPS } from '../lib/tags';

/** The tags most of the owner's games have are always there. The rest are behind a button. */
const COMMON = 8;

interface Props {
  /** The id for the panel with the rest. */
  id: string;
  /** Every tag the owner's games have, the most common first. */
  common: string[];
  chosen: string[];
  chip: (tag: string) => ReactNode;
}

/** The tags of the owner's own games, to choose from. */
export function TagChoices({ id: panel, common, chosen, chip }: Props) {
  const [all, setAll] = useState(false);
  // Tags that are chosen always show, so that they can be turned off.
  const always = common.slice(0, COMMON);
  const shown = [...always, ...chosen.filter((id) => !always.includes(id))];
  return (
    <>
      {shown.length > 0 && (
        <div className="library-filters">
          <div role="group" aria-label="Tags">
            {shown.map(chip)}
            {common.length > COMMON && (
              <button type="button" className="chip chip-opens" aria-expanded={all} aria-controls={panel} onClick={() => setAll(!all)}>
                More tags
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <path d="M2 4.5 6 8.5 10 4.5" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}
      <div id={panel} className="tag-panel" hidden={!all}>
        {all &&
          TAG_GROUPS.map((group) => ({ name: group.name, ids: group.tags.map(({ id }) => id).filter((id) => common.includes(id) && !shown.includes(id)) }))
            .filter(({ ids }) => ids.length)
            .map(({ name, ids }) => (
              <div key={name} role="group" aria-label={name}>
                <h2>{name}</h2>
                <div>{ids.map(chip)}</div>
              </div>
            ))}
      </div>
    </>
  );
}
