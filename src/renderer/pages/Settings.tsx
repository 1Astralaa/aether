import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SHORTCUTS, type ActionResult, type AetherSettings, type LibraryScan, type OverlayChoice, type PopupChoice, type Shortcut, type Sound, type StoreId, type UpdateState } from '../../shared/home';
import type { seasonOn } from '../../shared/seasons';
import { themeInUse, type ThemeChoice } from '../../shared/themes';
import { DEFAULT_ZOOM, stepZoom } from '../../shared/zoom';
import { ShortcutList } from '../components/ShortcutList';
import { SoundRows } from '../components/SoundRows';
import { StoreRow } from '../components/StoreRow';
import { Switch } from '../components/Switch';
import { MatchGames, MatchWindows, SeasonalThemes, ThemeChoices } from '../components/ThemeChoices';
import { CURRENT_VERSION } from '../lib/changelog';
import { timeLine } from '../lib/home';
import { foundLine } from '../lib/library';
import { activityTime, dayAndMonth, groupActivity, lastCheckedLine, pageBeside, seasonLine, settingsNote, SETTINGS_PAGES, updateLine, type SettingsPage } from '../lib/settings';

const tileId = (page: SettingsPage) => `settings-${page}`;

interface Props {
  /** Null shows the menu of pages. */
  page: SettingsPage | null;
  show: (page: SettingsPage | null) => void;
  settings: AetherSettings;
  scan: LibraryScan;
  scanning: boolean;
  now: Date;
  /** The theme in use, in words. */
  themeName: string;
  /** What is on now, if it has changed the theme. */
  season: ReturnType<typeof seasonOn>;
  /** Missing in the older version, which has no seasons. */
  setSeasonal?: (on: boolean) => void;
  setGameColours?: (on: boolean) => void;
  startScan: () => void;
  zoomTo: (percent: number) => void;
  connectStore: (store: StoreId, key: string, account: string | null) => Promise<ActionResult>;
  disconnectStore: (store: StoreId, account: string | null) => Promise<void>;
  refreshStores: () => Promise<void>;
  showInstalled: (store: StoreId) => Promise<void>;
  openKeyPage: (store: StoreId) => Promise<void>;
  /** Missing in the older version, which has no store windows. */
  signOut?: () => Promise<void>;
  windowsIsDark: boolean;
  changeTheme: (choice: ThemeChoice) => void;
  /** Null if this copy of Aether can't update itself. */
  update: UpdateState | null;
  checkingUpdate: boolean;
  checkForUpdate: () => void;
  startUpdate: () => void;
  setUpdateOnOpening: (on: boolean) => void;
  /** Missing if this copy of Aether can't turn it off. */
  setShowAccounts?: (on: boolean) => void;
  setStayInTray?: (on: boolean) => void;
  setMenuSounds?: (on: boolean) => void;
  setPopups: (choice: PopupChoice) => void;
  chooseSound: (sound: Sound) => void;
  setSoundVolume: (volume: number) => Promise<void>;
  addSound: (file: File) => Promise<void>;
  testPopup: () => void;
  setOverlay: (choice: OverlayChoice) => void;
  tryOverlay: () => void;
}

export function Settings({ page, show, settings, scan, scanning, now, themeName, season, setSeasonal, setGameColours, startScan, zoomTo, signOut, windowsIsDark, changeTheme, update, checkingUpdate, checkForUpdate, startUpdate, setUpdateOnOpening, setShowAccounts, setStayInTray, setMenuSounds, setPopups, chooseSound, setSoundVolume, addSound, testPopup, setOverlay, tryOverlay, ...stores }: Props) {
  const { accounts, showAccounts = true, stayInTray = false, menuSounds = false, zoom, popups, sound, overlay } = settings;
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

  // Older copies of Aether have no pop-ups, overlay, tray or updates.
  const pages = SETTINGS_PAGES.filter(({ id }) => (id === 'achievements' ? popups : id === 'sounds' ? setMenuSounds : id === 'overlay' ? overlay : id === 'tray' ? setStayInTray : id === 'updates' ? update : true));
  const main = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const before = useRef<SettingsPage | null>(null);
  /** The arrows keep the keyboard, so that they can be pressed again. */
  const turning = useRef(false);
  useLayoutEffect(() => {
    if (turning.current) turning.current = false;
    else if (page) title.current?.focus({ preventScroll: true });
    else if (before.current) document.getElementById(tileId(before.current))?.focus({ preventScroll: true });
    before.current = page;
  }, [page]);

  const beside = (direction: 1 | -1) => pages.find(({ id }) => id === pageBeside(pages.map(({ id }) => id), page!, direction))!;
  const turn = (direction: 1 | -1) => {
    turning.current = true;
    show(beside(direction).id);
  };

  // The arrow keys turn the page, unless something else is using them. App looks after Esc.
  useEffect(() => {
    if (!page) return;
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || main.current?.closest('[inert]')) return;
      if (event.target instanceof Element && event.target.closest('input, select, textarea')) return;
      if (event.key === 'ArrowLeft') turn(-1);
      else if (event.key === 'ArrowRight') turn(1);
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  });

  if (!page) {
    return (
      <main className="plain settings">
        <h1>Settings</h1>
        <ul className="settings-menu">
          {pages.map(({ id, name }) => (
            <li key={id}>
              <button type="button" id={tileId(id)} aria-labelledby={`${tileId(id)}-name`} aria-describedby={`${tileId(id)}-note`} onClick={() => show(id)}>
                <strong id={`${tileId(id)}-name`}>{name}</strong>
                <span id={`${tileId(id)}-note`}>{settingsNote(id, settings, update, themeName)}</span>
              </button>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const arrow = (direction: 1 | -1) => (
    <button type="button" className="arrow" aria-label={`${direction === 1 ? 'Next' : 'Previous'} page: ${beside(direction).name}`} title={beside(direction).name} onClick={() => turn(direction)}>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path d={direction === 1 ? 'M7.5 5l5 5-5 5' : 'M12.5 5l-5 5 5 5'} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );

  const themes = { choice: settings.theme, windowsIsDark, change: changeTheme, back: season ? dayAndMonth(season.over) : undefined };
  const contents: Record<SettingsPage, () => ReactNode> = {
    stores: () => (
      <>
        <p>Games installed from any of these show without connecting. Connect Steam to add the ones you own but haven’t installed. Aether never asks for a store’s password.</p>
        <div className="settings-columns">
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
          </ul>
          <ul>
            <li className="setting">
              <p>
                <strong>Games on this PC</strong>
                <span className="setting-note">
                  {foundLine(scan)}. Checked {timeLine(scan.scannedAt, now)}.
                </span>
              </p>
              <button type="button" className="button" aria-disabled={scanning} onClick={() => !scanning && startScan()}>
                {scanning ? 'Scanning' : 'Scan'}
              </button>
            </li>
            {scan.problems.length > 0 && (
              <li className="problems">
                <h2>Skipped</h2>
                <ul>
                  {scan.problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </li>
            )}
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
        </div>
      </>
    ),
    themes: () => (
      <>
        <p aria-live="polite">Using {themeName}.{season && ` ${seasonLine(season.over, themeInUse(settings.theme, windowsIsDark).name)}`}</p>
        <div className="settings-columns">
          <ul>
            <MatchWindows {...themes} />
            {setSeasonal && <SeasonalThemes on={settings.seasonal ?? false} change={setSeasonal} />}
            {setGameColours && <MatchGames on={settings.gameColours ?? false} change={setGameColours} />}
          </ul>
          <ul>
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
        </div>
        <ThemeChoices {...themes} />
      </>
    ),
    achievements: () => popups && (
      <>
        <p>
          Aether can show each Steam achievement as you unlock it, while Aether is open. Steam shows its own too, unless you turn off notifications in Steam’s settings. Aether can’t tell when you unlock one in Epic, GOG or Xbox.
        </p>
        <div className="settings-columns">
          <ul>
            <li className="setting">
              <p>
                <strong>Achievement pop-ups</strong>
                <span className="setting-note">In the bottom right of the screen. A game in exclusive full screen can hide them, so choose borderless in that game if you don’t see any.</span>
              </p>
              <Switch label="Achievement pop-ups" on={popups.show} change={(show) => setPopups({ ...popups, show })} />
            </li>
            {popups.show && (
              <li className="setting">
                <p>
                  <strong>Try it</strong>
                  <span className="setting-note">Shows an example, as it would look in a game.</span>
                </p>
                <button type="button" className="button" aria-label="Show an example pop-up" onClick={testPopup}>
                  Show example
                </button>
              </li>
            )}
          </ul>
          {popups.show && (
            <ul>
              <li className="setting">
                <p>
                  <strong>Pop-up sound</strong>
                </p>
                <Switch label="Pop-up sound" on={popups.sound} change={(on) => setPopups({ ...popups, sound: on })} />
              </li>
              {popups.sound && sound && <SoundRows sound={sound} chooseSound={chooseSound} setVolume={setSoundVolume} addSound={addSound} />}
            </ul>
          )}
        </div>
      </>
    ),
    sounds: () => setMenuSounds && (
      <>
        <p>A soft click when you press something in Aether, and a quieter one as you move with the keyboard.</p>
        <div className="settings-columns">
          <ul>
            <li className="setting" data-show="menu-sounds">
              <p>
                <strong>Menu sounds</strong>
                <span className="setting-note">Only in Aether’s own window. Achievement pop-ups have a sound of their own, under Achievements.</span>
              </p>
              <Switch label="Menu sounds" on={menuSounds} change={setMenuSounds} />
            </li>
          </ul>
        </div>
      </>
    ),
    overlay: () => overlay && (
      <>
        <p>
          Press a shortcut in a game to see the time, how long you’ve been playing and your downloads, to skip a song in Spotify or another player, or to go to Aether. It’s a window in front of the game, and Aether never puts anything into the game itself. The game carries on
          behind it.
        </p>
        <div className="settings-columns">
          <ul>
            <li className="setting">
              <p>
                <strong>Overlay</strong>
                <span className="setting-note">Works while Aether is open. A game in exclusive full screen may shrink to the taskbar while the overlay is open, so choose borderless in that game if it does. It stays closed while a Riot game, such as Valorant, is open, because of Riot’s anti-cheat.</span>
              </p>
              <Switch label="Overlay" on={overlay.show} change={(show) => setOverlay({ show, shortcut: overlay.shortcut })} />
            </li>
          </ul>
          {overlay.show && (
            <ul>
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
              <li className="setting" data-show="overlay">
                <p>
                  <strong>Try it</strong>
                  <span className="setting-note">Opens the overlay over Aether.</span>
                </p>
                <button type="button" className="button" aria-label="Show the overlay" onClick={tryOverlay}>
                  Show overlay
                </button>
              </li>
            </ul>
          )}
        </div>
      </>
    ),
    shortcuts: () => (
      <>
        <p>Everything you can do with the keyboard or mouse, in case you forget.</p>
        <ShortcutList overlay={overlay} changeOverlay={() => show('overlay')} />
      </>
    ),
    tray: () => setStayInTray && (
      <>
        <p>While Aether is in the tray, it still times your games and shows pop-ups. The tray is by the clock on your taskbar, and Windows may keep the icon behind the small arrow there.</p>
        <div className="settings-columns">
          <ul>
            <li className="setting" data-show="tray">
              <p>
                <strong>Keep running when closed</strong>
                <span className="setting-note">Closing the window leaves Aether in the tray. Click its icon to open it again, or right-click the icon to open a page or choose Quit Aether, which stops it completely.</span>
              </p>
              <Switch label="Keep running when closed" on={stayInTray} change={setStayInTray} />
            </li>
          </ul>
        </div>
      </>
    ),
    updates: () => update && (
      <>
        <p>Aether asks GitHub for a newer version when it opens and every 10 minutes, only while Online. It sends nothing about you or your games.</p>
        <div className="settings-columns">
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
          </ul>
          {update.possible && (
            <ul>
              <li className="setting">
                <p>
                  <strong>Update when Aether opens</strong>
                  <span className="setting-note">Installs an update before Aether opens, instead of waiting for you to press Update.</span>
                </p>
                <Switch label="Update when Aether opens" on={update.onOpening} change={setUpdateOnOpening} />
              </li>
            </ul>
          )}
        </div>
      </>
    ),
    activity: () => (
      <>
        <p>Every connection Aether has made.{signOut && ' A store’s window connects by itself, like a browser, so only its opening is listed.'} Offline blocks them all{signOut && ' and closes those windows'}, but games and store apps can still go online by themselves.</p>
        {activity.length ? (
          <ul id="activity-list">
            {activity.map((entry) => (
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
      </>
    ),
  };

  return (
    <main className="plain settings" ref={main}>
      <div className="settings-head">
        <button type="button" className="button" onClick={() => show(null)}>
          Back to Settings
        </button>
        {arrow(-1)}
        <h1 ref={title} tabIndex={-1} aria-live="polite">
          {SETTINGS_PAGES.find(({ id }) => id === page)!.name}
        </h1>
        {arrow(1)}
      </div>
      {/* A fresh one for each page, so that nothing half-open is carried over. */}
      <div key={page}>{contents[page]()}</div>
    </main>
  );
}
