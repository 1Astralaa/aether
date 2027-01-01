import { useEffect, useRef, useState } from 'react';
import type { OwnColours } from '../../shared/themes';
import { COLOUR_NAMES, COLOURS, dressIn, isLost, readable, warnings } from '../lib/own-theme';

interface Props {
  id: string;
  /** The colours to start from. */
  start: OwnColours;
  /** Whether there is one already, to change or delete. */
  saved: boolean;
  save: (colours: OwnColours) => void;
  remove: () => void;
  close: () => void;
}

/** Where the owner chooses the colours of their own theme. Nothing in Aether changes until they save it. */
export function OwnTheme({ id, start, saved, save, remove, close }: Props) {
  const [colours, setColours] = useState(start);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const problems = warnings(colours);
  const lost = isLost(colours);

  return (
    <section id={id} className="own-theme" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} ref={title} tabIndex={-1}>
        {saved ? 'Change your theme' : 'Make your own theme'}
      </h3>
      <p>Press a colour to change it. Aether stays as it is until you save.</p>
      <div className="own-theme-sides">
        <ul className="own-colours">
          {COLOURS.map((part) => (
            <li key={part}>
              <label>
                <input type="color" value={colours[part]} onChange={(event) => setColours({ ...colours, [part]: event.target.value })} />
                <span>
                  <strong>{COLOUR_NAMES[part].name}</strong>
                  <span className="setting-note">{COLOUR_NAMES[part].note}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div>
          {/* A picture of how it will look, with real words to judge. */}
          <div className="own-sample" aria-hidden="true" {...dressIn({ id: 'own', own: colours })}>
            <div className="own-sample-bar">
              <span>Home</span>
              <span>Library</span>
              <span>Store</span>
            </div>
            <p>Good evening</p>
            <p>Played for 2 hours yesterday</p>
            <div className="own-sample-panel">
              <p>Time played</p>
              <p>On this PC only</p>
            </div>
          </div>
          <div role="status" className="own-check" data-hard={problems.length > 0}>
            {problems.length ? (
              <ul>
                {problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
                {lost && <li>The text is almost the same colour as what’s behind it, so Aether can’t save this yet.</li>}
              </ul>
            ) : (
              <p>Everything is easy to read.</p>
            )}
          </div>
          {problems.length > 0 && (
            <button type="button" className="button" onClick={() => setColours(readable(colours))}>
              Make it easy to read
            </button>
          )}
        </div>
      </div>
      <div className="own-theme-buttons">
        <button type="button" className="button button-main" aria-disabled={lost} onClick={() => !lost && save(colours)}>
          {problems.length && !lost ? 'Save anyway' : 'Save and use'}
        </button>
        <button type="button" className="button" onClick={close}>
          Cancel
        </button>
        {saved && (
          <button type="button" className="button" onClick={remove}>
            Delete theme
          </button>
        )}
      </div>
    </section>
  );
}
