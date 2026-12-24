import { STORE_NAMES, type AetherSettings, type LibraryScan, type StoreId } from '../../shared/home';
import { DEFAULT_ZOOM, stepZoom } from '../../shared/zoom';
import { timeLine } from '../lib/home';
import { foundLine } from '../lib/library';
import { activityTime, groupActivity, storeStatus } from '../lib/settings';
import { STORE_IDS } from '../lib/store';

export const CHANGE_THEME_ID = 'change-theme';

interface Props {
  settings: AetherSettings;
  scan: LibraryScan;
  scanning: boolean;
  now: Date;
  /** The theme in use, in words. */
  themeName: string;
  startScan: () => void;
  zoomTo: (percent: number) => void;
  setConnected: (store: StoreId, connected: boolean) => void;
  openThemes: () => void;
}

export function Settings({ settings, scan, scanning, now, themeName, startScan, zoomTo, setConnected, openThemes }: Props) {
  const { activity, connected, zoom } = settings;

  const storeRow = (id: StoreId) => {
    const name = STORE_NAMES[id];
    const on = connected?.includes(id);
    return (
      <li key={id} className="setting">
        <p>
          <strong>{name}</strong> <span>{storeStatus(id, scan, connected)}</span>
        </p>
        {connected && (
          <button type="button" className={on ? 'button' : 'button button-main'} aria-label={`${on ? 'Disconnect' : 'Connect'} ${name}`} onClick={() => setConnected(id, !on)}>
            {on ? 'Disconnect' : 'Connect'}
          </button>
        )}
      </li>
    );
  };

  const zoomButton = (label: string, direction: 1 | -1) => {
    const next = stepZoom(zoom, direction);
    return (
      <button type="button" className="arrow" aria-label={label} aria-disabled={next === zoom} onClick={() => zoomTo(next)}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d={direction === 1 ? 'M4 10h12M10 4v12' : 'M4 10h12'} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </button>
    );
  };

  return (
    <main className="narrow settings">
      <h1 className="unseen">Settings</h1>

      <section aria-labelledby="activity">
        <h2 id="activity">Activity</h2>
        <p>Every connection Aether has made. Offline blocks them all, but games and store apps can still go online by themselves.</p>
        {activity.length ? (
          <ul>
            {groupActivity(activity).map((entry) => (
              <li key={entry.id} className="activity">
                <time dateTime={entry.at}>{activityTime(entry.at, now)}</time>
                <span>
                  {entry.reason}
                  {entry.times > 1 && `, ${entry.times} times`}
                  {entry.failed && ' (didn’t work)'}
                </span>
                <span>{entry.address}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="setting">None yet. While Online, Aether connects to the stores to show games and prices.</p>
        )}
      </section>

      <section aria-labelledby="stores">
        <h2 id="stores">Stores</h2>
        <p>
          {connected
            ? 'You sign in on the store’s own page. Aether never sees your password.'
            : 'Signing in to your stores isn’t built yet. Aether finds installed Steam games without it.'}
        </p>
        <ul>{STORE_IDS.map(storeRow)}</ul>
      </section>

      <section aria-labelledby="this-pc">
        <h2 id="this-pc">This PC</h2>
        <ul>
          <li className="setting">
            <p>
              {foundLine(scan)}. <span>Checked {timeLine(scan.scannedAt, now)}.</span>
            </p>
            <button type="button" className="button" aria-disabled={scanning} onClick={() => !scanning && startScan()}>
              {scanning ? 'Scanning' : 'Scan'}
            </button>
          </li>
          {scan.problems.length > 0 && (
            <li className="problems">
              <h3>Skipped</h3>
              <ul>
                {scan.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </li>
          )}
          <li className="setting">
            <p>
              <strong>Theme</strong> <span>{themeName}</span>
            </p>
            <button type="button" id={CHANGE_THEME_ID} className="button" aria-label="Change theme" onClick={openThemes}>
              Change
            </button>
          </li>
          <li className="setting setting-zoom">
            <p>
              <strong>Zoom</strong> <span role="status">{zoom}%</span>
              <span className="setting-note">You can also hold Ctrl and press + or −, or turn the mouse wheel. Ctrl and 0 resets it.</span>
            </p>
            <div className="zoom-buttons">
              <button type="button" className="button" aria-label="Reset zoom" aria-disabled={zoom === DEFAULT_ZOOM} onClick={() => zoomTo(DEFAULT_ZOOM)}>
                Reset
              </button>
              {zoomButton('Zoom out', -1)}
              {zoomButton('Zoom in', 1)}
            </div>
          </li>
        </ul>
      </section>
    </main>
  );
}
