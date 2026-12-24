import { STORE_NAMES, type AetherSettings, type LibraryScan, type StoreId } from '../../shared/home';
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
  setConnected: (store: StoreId, connected: boolean) => void;
  openThemes: () => void;
}

export function Settings({ settings, scan, scanning, now, themeName, startScan, setConnected, openThemes }: Props) {
  const { activity, connected } = settings;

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
          <p className="setting">None. Aether only connects when you check the stores.</p>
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
        </ul>
      </section>
    </main>
  );
}
