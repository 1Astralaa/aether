import { useState } from 'react';
import { SHORTCUTS, type ActionResult, type AetherSettings, type LibraryScan, type OverlayChoice, type PopupChoice, type Shortcut, type Sound, type StoreId, type UpdateState } from '../../shared/home';
import { DEFAULT_ZOOM, stepZoom } from '../../shared/zoom';
import { SoundRows } from '../components/SoundRows';
import { StoreRow } from '../components/StoreRow';
import { Switch } from '../components/Switch';
import { CURRENT_VERSION } from '../lib/changelog';
import { timeLine } from '../lib/home';
import { foundLine } from '../lib/library';
import { activityTime, groupActivity, lastCheckedLine, updateLine } from '../lib/settings';

export const CHANGE_THEME_ID = 'change-theme';
/** How many connections show until the owner asks for the rest. */
const FEW = 3;

interface Props {
  settings: AetherSettings;
  scan: LibraryScan;
  scanning: boolean;
  now: Date;
  /** The theme in use, in words. */
  themeName: string;
  startScan: () => void;
  zoomTo: (percent: number) => void;
  connectStore: (store: StoreId, key: string, account: string | null) => Promise<ActionResult>;
  disconnectStore: (store: StoreId, account: string | null) => Promise<void>;
  refreshStores: () => Promise<void>;
  showInstalled: (store: StoreId) => Promise<void>;
  openKeyPage: (store: StoreId) => Promise<void>;
  /** Missing in the older version, which has no store windows. */
  signOut?: () => Promise<void>;
  openThemes: () => void;
  /** Null if this copy of Aether can't update itself. */
  update: UpdateState | null;
  checkingUpdate: boolean;
  checkForUpdate: () => void;
  startUpdate: () => void;
  setUpdateOnOpening: (on: boolean) => void;
  /** Missing if this copy of Aether can't turn it off. */
  setShowAccounts?: (on: boolean) => void;
  setPopups: (choice: PopupChoice) => void;
  chooseSound: (sound: Sound) => void;
  setSoundVolume: (volume: number) => Promise<void>;
  addSound: (file: File) => Promise<void>;
  testPopup: () => void;
  setOverlay: (choice: OverlayChoice) => void;
  tryOverlay: () => void;
}

export function Settings({ settings, scan, scanning, now, themeName, startScan, zoomTo, signOut, openThemes, update, checkingUpdate, checkForUpdate, startUpdate, setUpdateOnOpening, setShowAccounts, setPopups, chooseSound, setSoundVolume, addSound, testPopup, setOverlay, tryOverlay, ...stores }: Props) {
  const { accounts, showAccounts = true, zoom, popups, sound, overlay } = settings;
  const [allActivity, setAllActivity] = useState(false);
  const activity = groupActivity(settings.activity);
  const [signingOut, setSigningOut] = useState(false);
  const leaveStores = async () => {
    if (signingOut) return;
    setSigningOut(true);
    await signOut?.();
    setSigningOut(false);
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
    <main className="plain settings">
      <h1 className="unseen">Settings</h1>

      <section aria-labelledby="activity">
        <div className="activity-head">
          <h2 id="activity">Activity</h2>
          {activity.length > FEW && (
            <button type="button" className="arrow" aria-label="Show all activity" aria-expanded={allActivity} aria-controls="activity-list" onClick={() => setAllActivity(!allActivity)}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </div>
        <p>Every connection Aether has made.{signOut && ' A store’s window connects by itself, like a browser, so only its opening is listed.'} Offline blocks them all{signOut && ' and closes those windows'}, but games and store apps can still go online by themselves.</p>
        {activity.length ? (
          <ul id="activity-list">
            {(allActivity ? activity : activity.slice(0, FEW)).map((entry) => (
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

      {update && (
        <section aria-labelledby="updates">
          <h2 id="updates">Updates</h2>
          <p>Aether asks GitHub for a newer version when it opens and every 10 minutes, only while Online. It sends nothing about you or your games.</p>
          <ul>
            <li className="setting">
              <p>
                <strong>Aether {CURRENT_VERSION.version}</strong>{' '}
                <span role="status">{updateLine(update, now)}</span>
                {update.possible && <span className="setting-note">{lastCheckedLine(update, now)}</span>}
              </p>
              {update.possible &&
                (update.available ? (
                  <button type="button" className="button" onClick={startUpdate}>
                    Update
                  </button>
                ) : (
                  <button type="button" className="button" aria-disabled={checkingUpdate} onClick={() => !checkingUpdate && checkForUpdate()}>
                    {checkingUpdate ? 'Checking' : 'Check for updates'}
                  </button>
                ))}
            </li>
            {update.possible && (
              <li className="setting">
                <p>
                  <strong>Update when Aether opens</strong>
                  <span className="setting-note">Installs an update before Aether opens, instead of waiting for you to press Update.</span>
                </p>
                <Switch label="Update when Aether opens" on={update.onOpening} change={setUpdateOnOpening} />
              </li>
            )}
          </ul>
        </section>
      )}

      <section aria-labelledby="stores">
        <h2 id="stores">Stores</h2>
        <p>Games installed from any of these show without connecting. Connect Steam to add the ones you own but haven’t installed. Aether never asks for a store’s password.</p>
        <ul>
          {accounts.map((account) => (
            <StoreRow
              key={account.store}
              account={account}
              scan={scan}
              now={now}
              connect={(key, person) => stores.connectStore(account.store, key, person)}
              disconnect={(person) => stores.disconnectStore(account.store, person)}
              refresh={stores.refreshStores}
              showInstalled={() => stores.showInstalled(account.store)}
              openKeyPage={() => stores.openKeyPage(account.store)}
            />
          ))}
          {setShowAccounts && accounts.some(({ accounts: connected = [] }) => connected.length > 0) && (
            <li className="setting">
              <p>
                <strong>Accounts on games</strong>
                <span className="setting-note">Shows the name and picture of the account that owns each game.</span>
              </p>
              <Switch label="Accounts on games" on={showAccounts} change={setShowAccounts} />
            </li>
          )}
          {signOut && (
            <li className="setting">
              <p>
                <strong>Store windows</strong>
                <span className="setting-note">Buying opens a store’s own page in a window of its own, which remembers that you signed in there. Signing out closes those windows and deletes that.</span>
              </p>
              <button type="button" className="button" aria-label="Sign out of store windows" aria-disabled={signingOut} onClick={leaveStores}>
                {signingOut ? 'Signing out' : 'Sign out'}
              </button>
            </li>
          )}
        </ul>
      </section>

      {popups && (
        <section aria-labelledby="achievements">
          <h2 id="achievements">Achievements</h2>
          <p>
            Aether can show each Steam achievement as you unlock it, while Aether is open. Steam shows its own too, unless you turn off notifications in Steam’s settings. Aether can’t tell when you unlock one in Epic, GOG or
            Xbox.
          </p>
          <ul>
            <li className="setting">
              <p>
                <strong>Achievement pop-ups</strong>
                <span className="setting-note">In the bottom right of the screen. A game in exclusive full screen can hide them, so choose borderless in that game if you don’t see any.</span>
              </p>
              <Switch label="Achievement pop-ups" on={popups.show} change={(show) => setPopups({ ...popups, show })} />
            </li>
            {popups.show && (
              <>
                <li className="setting">
                  <p>
                    <strong>Pop-up sound</strong>
                  </p>
                  <Switch label="Pop-up sound" on={popups.sound} change={(on) => setPopups({ ...popups, sound: on })} />
                </li>
                {popups.sound && sound && <SoundRows sound={sound} chooseSound={chooseSound} setVolume={setSoundVolume} addSound={addSound} />}
                <li className="setting">
                  <p>
                    <strong>Try it</strong>
                    <span className="setting-note">Shows an example, as it would look in a game.</span>
                  </p>
                  <button type="button" className="button" aria-label="Show an example pop-up" onClick={testPopup}>
                    Show example
                  </button>
                </li>
              </>
            )}
          </ul>
        </section>
      )}

      {overlay && (
        <section aria-labelledby="overlay">
          <h2 id="overlay">In-game overlay</h2>
          <p>
            Press a shortcut in a game to see the time, how long you’ve been playing and your downloads, or to go to Aether. It’s a window in front of the game, and Aether never puts anything into the game itself. The game carries
            on behind it.
          </p>
          <ul>
            <li className="setting">
              <p>
                <strong>Overlay</strong>
                <span className="setting-note">Works while Aether is open. A game in exclusive full screen may shrink to the taskbar while the overlay is open, so choose borderless in that game if it does.</span>
              </p>
              <Switch label="Overlay" on={overlay.show} change={(show) => setOverlay({ show, shortcut: overlay.shortcut })} />
            </li>
            {overlay.show && (
              <>
                <li className="setting">
                  <p>
                    <strong>Shortcut</strong>
                    <span className="setting-note">
                      {overlay.taken ? `Another program is already using ${overlay.shortcut}, so it won’t open the overlay. Choose a different one.` : 'While Aether is open, other programs don’t get these keys.'}
                    </span>
                  </p>
                  <select className="setting-choice" aria-label="Overlay shortcut" value={overlay.shortcut} onChange={(event) => setOverlay({ show: true, shortcut: event.target.value as Shortcut })}>
                    {SHORTCUTS.map((shortcut) => (
                      <option key={shortcut}>{shortcut}</option>
                    ))}
                  </select>
                </li>
                <li className="setting">
                  <p>
                    <strong>Try it</strong>
                    <span className="setting-note">Opens the overlay over Aether.</span>
                  </p>
                  <button type="button" className="button" aria-label="Show the overlay" onClick={tryOverlay}>
                    Show overlay
                  </button>
                </li>
              </>
            )}
          </ul>
        </section>
      )}
    </main>
  );
}
