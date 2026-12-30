import { useRef, useState } from 'react';
import { STORE_NAMES, type GameKind, type LibraryGame, type LibraryScan, type RunningGame, type StoreAccount, type StoreId } from '../../shared/home';
import type { LibraryLayout, SortId } from '../../shared/layout';
import { CustomiseButton, CustomisePanel } from '../components/Customise';
import { GameCard } from '../components/GameCard';
import { LibraryChoices } from '../components/LibraryChoices';
import { byInstalled, byStores, hiddenLine, limitLine, searchGames, SORTS, sortGames, type InstalledFilter } from '../lib/library';
import { resetLibrary } from '../lib/layout';
import { Avatar } from '../components/People';
import { byOwners, type NamedPerson } from '../lib/people';
import { STORE_IDS } from '../lib/store';

export interface LibraryView {
  kind: GameKind;
  installed: InstalledFilter;
  /** Any number of stores. None means every store. */
  stores: StoreId[];
  /** Ids of connected accounts. None means every account, and games on no account too. */
  owners: string[];
}

interface Props {
  scan: LibraryScan;
  accounts: StoreAccount[];
  /** The accounts to name on games, or none if the owner turned that off. */
  people: NamedPerson[];
  running: RunningGame[];
  now: Date;
  query: string;
  clearQuery: () => void;
  view: LibraryView;
  setView: (view: LibraryView) => void;
  layout: LibraryLayout;
  setLayout: (layout: LibraryLayout) => void;
  /** False in the older version, where only the order can be changed. */
  canCustomise: boolean;
  open: (game: LibraryGame) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
  goToSettings: () => void;
  /** How many there are to look back on. */
  pastRecaps: number;
  openRecaps: () => void;
}

export const PAST_RECAPS_ID = 'past-recaps';

const PANEL_ID = 'customise-library';

export function Library({ scan, accounts, people, running, now, query, clearQuery, view, setView, layout, setLayout, canCustomise, open, play, install, goToSettings, pastRecaps, openRecaps }: Props) {
  const firstChip = useRef<HTMLButtonElement>(null);
  const [customising, setCustomising] = useState(false);
  const matches = searchGames(scan.games, query);
  const hasApps = scan.games.some((game) => game.kind === 'app');
  // If the last app is uninstalled, its button goes away, so don't stay on it.
  const kind = hasApps ? view.kind : 'game';
  const ofKind = matches.filter((game) => game.kind === kind);
  // With nothing left to install, there is nothing to choose between.
  const hasMore = scan.games.some((game) => !game.installed);
  const installed = hasMore ? view.installed : 'any';
  // With one account there is nothing to choose between.
  const choices = people.length > 1 ? people : [];
  // An account that has been disconnected has no button to turn off.
  const owners = view.owners.filter((id) => choices.some((person) => person.id === id));
  const fromStores = byOwners(byStores(ofKind, view.stores), owners);
  const shown = sortGames(byInstalled(fromStores, installed), layout.sort);
  const filtered = installed !== 'any' || view.stores.length > 0 || owners.length > 0;
  const limit = limitLine(view.stores, accounts);
  const things = kind === 'app' ? 'apps' : 'games';

  const clearFilters = () => {
    setView({ ...view, installed: 'any', stores: [], owners: [] });
    // The button that was pressed goes away, so keep the keyboard's place.
    firstChip.current?.focus();
  };

  const close = () => {
    setCustomising(false);
    document.querySelector<HTMLElement>(`[aria-controls="${PANEL_ID}"]`)?.focus();
  };

  const kindButton = (id: GameKind, label: string) => (
    <button type="button" ref={id === 'game' ? firstChip : undefined} className="chip" aria-pressed={kind === id} onClick={() => setView({ ...view, kind: id })}>
      {label} <span>{matches.filter((game) => game.kind === id).length}</span>
    </button>
  );

  const installedButton = (id: InstalledFilter, label: string) => (
    <button type="button" className="chip" aria-pressed={installed === id} onClick={() => setView({ ...view, installed: installed === id ? 'any' : id })}>
      {label} <span>{byInstalled(fromStores, id).length}</span>
    </button>
  );

  const storeButton = (id: StoreId) => {
    const chosen = view.stores.includes(id);
    const stores = chosen ? view.stores.filter((other) => other !== id) : [...view.stores, id];
    return (
      <button key={id} type="button" className="chip" aria-pressed={chosen} onClick={() => setView({ ...view, stores })}>
        {STORE_NAMES[id]} <span>{byInstalled(byOwners(byStores(ofKind, [id]), owners), installed).length}</span>
      </button>
    );
  };

  const ownerButton = ({ id, picture, label }: NamedPerson) => {
    const chosen = owners.includes(id);
    return (
      <button key={id} type="button" className="chip chip-person" aria-pressed={chosen} onClick={() => setView({ ...view, owners: chosen ? owners.filter((other) => other !== id) : [...owners, id] })}>
        <Avatar picture={picture} label={label} />
        <span className="person-name">{label}</span> <span>{byInstalled(byOwners(byStores(ofKind, view.stores), [id]), installed).length}</span>
      </button>
    );
  };

  const emptyLine = () => {
    if (owners.length && !fromStores.length) return `No ${things} on ${owners.length > 1 ? 'those accounts' : 'that account'} to show.`;
    if (view.stores.length && !fromStores.length) {
      const names = view.stores.map((id) => STORE_NAMES[id]);
      return `No ${things} from ${new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(names)} to show.`;
    }
    if (installed === 'yes') return 'None of these are installed.';
    if (installed === 'no') return 'All of these are installed.';
    if (scan.storesHidden.length) return `${hiddenLine(scan.storesHidden)}.`;
    if (!scan.storesFound.length) return 'Aether couldn’t find any stores on this PC. If one is installed, open it once, then scan again.';
    return 'No installed games found. Install one from Steam, Epic, GOG or Xbox and it will appear here.';
  };

  return (
    <main className="wide">
      <h1 className="unseen">Library</h1>
      <div className="library-tools">
        {kindButton('game', 'All games')}
        {hasApps && kindButton('app', 'Apps')}
        {pastRecaps > 0 && (
          <button type="button" className="chip" id={PAST_RECAPS_ID} onClick={openRecaps}>
            Past recaps <span>{pastRecaps}</span>
          </button>
        )}
        <select aria-label="Sort by" value={layout.sort} onChange={(event) => setLayout({ ...layout, sort: event.target.value as SortId })}>
          {Object.entries(SORTS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        {canCustomise && <CustomiseButton open={customising} panel={PANEL_ID} toggle={() => setCustomising(!customising)} />}
      </div>
      {canCustomise && (
        <CustomisePanel id={PANEL_ID} open={customising} page="Library" note="Choose how your games look here. Changes are saved as you make them." reset={() => setLayout(resetLibrary(layout))} close={close}>
          <LibraryChoices layout={layout} change={setLayout} hasPeople={people.length > 0} />
        </CustomisePanel>
      )}
      <div className="library-filters">
        {hasMore && (
          <div role="group" aria-label="Installed or not">
            {installedButton('yes', 'Installed')}
            {installedButton('no', 'Not installed')}
          </div>
        )}
        {choices.length > 0 && (
          <div role="group" aria-label="Accounts">
            {choices.map(ownerButton)}
          </div>
        )}
        <div role="group" aria-label="Stores">
          {STORE_IDS.map(storeButton)}
          {filtered && (
            <button type="button" className="link" aria-label="Clear filters" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>
      </div>
      {limit && <p className="library-limit">{limit}</p>}

      {shown.length ? (
        <ul className={layout.style === 'list' ? 'library-list' : 'library-grid'} data-size={layout.size}>
          {shown.map((game) => (
            <GameCard key={game.id} game={game} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading="h2" lines={layout} open={() => open(game)} play={() => play(game)} install={() => install(game)} />
          ))}
        </ul>
      ) : (
        <div className="row-empty">
          {query.trim() ? (
            <>
              <p>
                No {things} match “{query.trim()}”{filtered && ofKind.length > 0 && ' with these filters'}.
              </p>
              {filtered && ofKind.length > 0 && (
                <button type="button" className="button" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
              <button type="button" className="button" onClick={clearQuery}>
                Clear search
              </button>
            </>
          ) : (
            <>
              <p>{emptyLine()}</p>
              {filtered ? (
                <button type="button" className="button" onClick={clearFilters}>
                  Clear filters
                </button>
              ) : (
                <button type="button" className="button" onClick={goToSettings}>
                  Open Settings
                </button>
              )}
            </>
          )}
        </div>
      )}

      {scan.problems.length > 0 && (
        <p className="library-note">
          Some things were skipped, so a game may be missing.{' '}
          <button type="button" className="link" onClick={goToSettings}>
            See why in Settings
          </button>
        </p>
      )}
    </main>
  );
}
