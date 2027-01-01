import type { GameLines, LibraryLayout } from '../../shared/layout';
import { SIZE_NAMES, STYLE_NAMES } from '../lib/layout';

interface Props {
  layout: LibraryLayout;
  change: (layout: LibraryLayout) => void;
  /** Whether games say which account has them. */
  hasPeople: boolean;
}

/** How the Library looks. */
export function LibraryChoices({ layout, change, hasPeople }: Props) {
  const lines: Partial<Record<keyof GameLines, string>> = { playtime: 'Playtime', stores: 'Stores', ...(hasPeople && { accounts: 'Accounts' }) };

  const choose = <K extends 'style' | 'size'>(title: string, key: K, names: Record<LibraryLayout[K], string>) => (
    <div role="group" aria-label={title}>
      <h3>{title}</h3>
      <div>
        {(Object.keys(names) as LibraryLayout[K][]).map((id) => (
          <button key={id} type="button" className="chip" aria-pressed={layout[key] === id} onClick={() => change({ ...layout, [key]: id })}>
            {names[id]}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="customise-groups">
      {choose('Show games as', 'style', STYLE_NAMES)}
      {layout.style === 'covers' && choose('Cover size', 'size', SIZE_NAMES)}
      <div role="group" aria-label="When the mouse rests on a cover">
        <h3>When the mouse rests on a cover</h3>
        <div>
          <button type="button" className="chip" aria-pressed={layout.look} title="On every page with your games" onClick={() => change({ ...layout, look: !layout.look })}>
            Quick look
          </button>
        </div>
      </div>
      <div role="group" aria-label="Say for each game">
        <h3>Say for each game</h3>
        <div>
          {(Object.keys(lines) as (keyof GameLines)[]).map((id) => (
            <button key={id} type="button" className="chip" aria-pressed={layout[id]} onClick={() => change({ ...layout, [id]: !layout[id] })}>
              {lines[id]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
