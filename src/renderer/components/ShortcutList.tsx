import { Fragment } from 'react';
import type { OverlayState } from '../../shared/home';
import { shortcutColumns } from '../lib/shortcuts';

interface Props {
  /** Missing in the older version, which has no overlay. */
  overlay?: OverlayState;
  /** Opens the page where its keys are chosen. */
  changeOverlay: () => void;
}

/** Every shortcut in Aether, on its own page of Settings. */
export function ShortcutList({ overlay, changeOverlay }: Props) {
  return (
    <div className="settings-columns">
      {shortcutColumns(overlay).map((groups) => (
        <div key={groups[0]!.name}>
          {groups.map(({ name, rows }) => (
            <section key={name} className="shortcuts">
              <h2>{name}</h2>
              <ul>
                {rows.map(({ does, ways, note, canChange }) => (
                  <li key={does} className="setting">
                    <p>
                      <strong>{does}</strong>
                      {note && <span className="setting-note">{note}</span>}
                    </p>
                    {ways.length > 0 && (
                      <p className="shortcut-keys">
                        {ways.map((keys, at) => (
                          <Fragment key={keys.join()}>
                            {at > 0 && <span> or </span>}
                            {/* Together, so that a narrow window never splits them. */}
                            <span className="shortcut-way">
                              {keys.map((key) => (
                                <kbd key={key}>{key}</kbd>
                              ))}
                            </span>
                          </Fragment>
                        ))}
                      </p>
                    )}
                    {canChange && (
                      <button type="button" className="button" aria-label="Change the overlay’s shortcut" onClick={changeOverlay}>
                        Change
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ))}
    </div>
  );
}
