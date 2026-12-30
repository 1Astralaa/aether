import { useRef, useState } from 'react';
import { STORE_NAMES, type LibraryGame, type LibraryScan, type RunningGame, type Shelves, type StoreAccount, type StoreId } from '../../shared/home';
import type { LibraryLayout, SortId } from '../../shared/layout';
import { CustomiseButton, CustomisePanel } from '../components/Customise';
import { EmptyPage } from '../components/Mascot';
import { EditCollection } from '../components/EditCollection';
import { GameCard, starId } from '../components/GameCard';
import { LibraryChoices } from '../components/LibraryChoices';
import { NewCollection } from '../components/NewCollection';
import { onShelf, shelfToShow, type ShelfId } from '../lib/collections';
import { byInstalled, byStores, hiddenLine, limitLine, searchGames, SORTS, sortGames, type InstalledFilter } from '../lib/library';
import { resetLibrary } from '../lib/layout';
import { Avatar } from '../components/People';
import { useSteady } from '../lib/steady';
import { byOwners, type NamedPerson } from '../lib/people';
import { STORE_IDS } from '../lib/store';
import { PAGES, SUGGEST_ID } from './pages';

export interface LibraryView {
  shelf: ShelfId;
  installed: InstalledFilter;
  /** Any number of stores. None means every store. */
  stores: StoreId[];
  /** Ids of connected accounts. None means every account, and games on no account too. */
  owners: string[];
}

/** Changes to favourites and collections. Each gives false if it didn't work. */
export interface ShelfActions {
  setFavourite: (game: LibraryGame, on: boolean) => Promise<boolean>;
  /** Gives the new collection's id. */
  create: (name: string, game: LibraryGame | null) => Promise<number | null>;
  rename: (id: number, name: string) => Promise<boolean>;
  remove: (id: number) => Promise<boolean>;
  put: (id: number, game: LibraryGame, on: boolean) => Promise<boolean>;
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
  shelves: Shelves;
  /** Missing in the older version, which has no favourites or collections. */
  change?: ShelfActions;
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
  /** Opens What to play. Missing in the older version. */
  suggest?: () => void;
}

export const PAST_RECAPS_ID = 'past-recaps';

const PANEL_ID = 'customise-library';

export function Library({ scan, accounts, people, running, now, query, clearQuery, shelves, change, view, setView, layout, setLayout, canCustomise, open, play, install, goToSettings, pastRecaps, openRecaps, suggest }: Props) {
  const firstChip = useRef<HTMLButtonElement>(null);
  const [customising, setCustomising] = useState(false);
  const matches = searchGames(scan.games, query);
  const hasApps = scan.games.some((game) => game.kind === 'app');
  // If the last app is uninstalled or a collection is deleted, its button goes away, so don't stay on it.
  const shelf = shelfToShow(view.shelf, hasApps, shelves);
  const collection = shelves.collections.find(({ id }) => id === shelf);
  const [editing, setEditing] = useState(false);
  const choosing = editing ? collection : undefined;
  // While choosing, everything is there to choose from.
  const onIt = choosing ? matches : onShelf(matches, shelf, shelves);
  // With nothing left to install, there is nothing to choose between.
  const hasMore = scan.games.some((game) => !game.installed);
  const installed = hasMore ? view.installed : 'any';
  // With one account there is nothing to choose between.
  const choices = people.length > 1 ? people : [];
  // An account that has been disconnected has no button to turn off.
  const owners = view.owners.filter((id) => choices.some((person) => person.id === id));
  const fromStores = byOwners(byStores(onIt, view.stores), owners);
  const shown = sortGames(byInstalled(fromStores, installed), layout.sort);
  const filtered = installed !== 'any' || view.stores.length > 0 || owners.length > 0;
  const limit = limitLine(view.stores, accounts);
  const things = shelf === 'apps' ? 'apps' : 'games';
  const place = choosing ? '' : shelf === 'favourites' ? ' in Favourites' : collection ? ` in ${collection.name}` : '';

  const clearFilters = () => {
    setView({ ...view, installed: 'any', stores: [], owners: [] });
    // The button that was pressed goes away, so keep the keyboard's place.
    firstChip.current?.focus();
  };

  const close = () => {
    setCustomising(false);
    document.querySelector<HTMLElement>(`[aria-controls="${PANEL_ID}"]`)?.focus();
  };

  const show = (id: ShelfId) => {
    setView({ ...view, shelf: id });
    setEditing(false);
  };

  const shelfButton = (id: ShelfId, label: string) => (
    <button key={id} type="button" ref={id === 'all' ? firstChip : undefined} className="chip" aria-pressed={shelf === id} onClick={() => show(id)}>
      {label} <span>{onShelf(matches, id, shelves).length}</span>
    </button>
  );

  const create = async (name: string) => {
    const id = await change!.create(name, null);
    if (id === null) return false;
    // Everything shows, so that any game can be chosen.
    setView({ shelf: id, installed: 'any', stores: [], owners: [] });
    clearQuery();
    setEditing(!shelves.collections.some((known) => known.id === id));
    return true;
  };

  const edit = () => setEditing(true);

  const stopEditing = () => {
    setEditing(false);
    firstChip.current?.focus();
  };

  const setFavourite = useSteady((game: LibraryGame, on: boolean) => {
    if (shelf === 'favourites' && !on) {
      // Its card is about to go away, so move the keyboard's place to the next one.
      const at = shown.indexOf(game);
      const next = shown[at + 1] ?? shown[at - 1];
      (next ? document.getElementById(starId(next.id)) : firstChip.current)?.focus({ preventScroll: true });
    }
    void change!.setFavourite(game, on);
  });
  const setAdded = useSteady((game: LibraryGame, added: boolean) => choosing && void change!.put(choosing.id, game, added));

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
        {STORE_NAMES[id]} <span>{byInstalled(byOwners(byStores(onIt, [id]), owners), installed).length}</span>
      </button>
    );
  };

  const ownerButton = ({ id, picture, label }: NamedPerson) => {
    const chosen = owners.includes(id);
    return (
      <button key={id} type="button" className="chip chip-person" aria-pressed={chosen} onClick={() => setView({ ...view, owners: chosen ? owners.filter((other) => other !== id) : [...owners, id] })}>
        <Avatar picture={picture} label={label} />
        <span className="person-name">{label}</span> <span>{byInstalled(byOwners(byStores(onIt, view.stores), [id]), installed).length}</span>
      </button>
    );
  };

  const emptyLine = () => {
    if (owners.length && !fromStores.length) return `No ${things} on ${owners.length > 1 ? 'those accounts' : 'that account'} to show.`;
    if (view.stores.length && !fromStores.length) {
      const names = view.stores.map((id) => STORE_NAMES[id]);
      return `No ${things} from ${new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(names)} to show.`;
    }
    if (!filtered && shelf === 'favourites') return 'No favourites yet. Press the star on any game to add it.';
    if (!filtered && collection) return 'Nothing here yet. Edit this collection to choose its games.';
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
        <div role="group" aria-label="Collections" className="shelves">
          {shelfButton('all', 'All games')}
          {change && shelfButton('favourites', 'Favourites')}
          {shelves.collections.map(({ id, name }) => shelfButton(id, name))}
          {hasApps && shelfButton('apps', 'Apps')}
          {change && <NewCollection create={create} />}
          {change && collection && !choosing && (
            <button type="button" className="link" onClick={edit}>
              Edit collection
            </button>
          )}
        </div>
        <div className="library-end">
          {suggest && (
            <button type="button" className="chip" id={SUGGEST_ID} onClick={suggest}>
              {PAGES.suggest.title}
            </button>
          )}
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
      </div>
      {canCustomise && (
        <CustomisePanel id={PANEL_ID} open={customising} page="Library" note="Choose how your games look here. Changes are saved as you make them." reset={() => setLayout(resetLibrary(layout))} close={close}>
          <LibraryChoices layout={layout} change={setLayout} hasPeople={people.length > 0} />
        </CustomisePanel>
      )}
      {change && choosing && (
        <EditCollection
          key={choosing.id}
          collection={choosing}
          rename={(name) => change.rename(choosing.id, name)}
          remove={async () => {
            if (await change.remove(choosing.id)) stopEditing();
          }}
          done={stopEditing}
        />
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
            <GameCard key={game.id} game={game} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading="h2" lines={layout} favourite={shelves.favourites.includes(game.id)} setFavourite={change && setFavourite} added={choosing?.games.includes(game.id)} setAdded={change && choosing && setAdded} open={open} play={play} install={install} />
          ))}
        </ul>
      ) : (
        <EmptyPage>
          {query.trim() ? (
            <>
              <p>
                No {things}{place} match “{query.trim()}”{filtered && onIt.length > 0 && ' with these filters'}.
              </p>
              {filtered && onIt.length > 0 && (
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
              ) : collection ? (
                <button type="button" className="button" onClick={edit}>
                  Edit collection
                </button>
              ) : shelf === 'favourites' ? (
                <button type="button" className="button" onClick={() => show('all')}>
                  Show all games
                </button>
              ) : (
                <button type="button" className="button" onClick={goToSettings}>
                  Open Settings
                </button>
              )}
            </>
          )}
        </EmptyPage>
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
