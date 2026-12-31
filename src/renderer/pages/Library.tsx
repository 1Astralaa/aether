import { useRef, useState, type MouseEvent } from 'react';
import { STORE_NAMES, type LibraryGame, type LibraryScan, type RunningGame, type Shelves, type StoreAccount, type StoreId } from '../../shared/home';
import type { LibraryLayout, SortId } from '../../shared/layout';
import { CustomiseButton, CustomisePanel } from '../components/Customise';
import { EmptyPage } from '../components/Mascot';
import { EditCollection } from '../components/EditCollection';
import { TidyUp } from '../components/TidyUp';
import { cardId, GameCard, starId } from '../components/GameCard';
import { GameMenu, type MenuSpot } from '../components/GameMenu';
import { LibraryChoices } from '../components/LibraryChoices';
import { NewCollection } from '../components/NewCollection';
import { notHidden, onShelf, shelfToShow, type ShelfId } from '../lib/collections';
import { byInstalled, byStores, hiddenLine, limitLine, searchGames, SORTS, sortGames, type InstalledFilter } from '../lib/library';
import { resetLibrary } from '../lib/layout';
import { Avatar } from '../components/People';
import { useSteady } from '../lib/steady';
import { byOwners, type NamedPerson } from '../lib/people';
import { fitsPlayed, type PlayedFilter } from '../lib/suggest';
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

/** Changes to favourites, collections and hidden games. Each gives false if it didn't work. */
export interface ShelfActions {
  setFavourite: (game: LibraryGame, on: boolean) => Promise<boolean>;
  /** Hides games, or shows them again. Offers Undo when `undo` is true. */
  setHidden: (games: LibraryGame[], on: boolean, undo?: boolean) => Promise<boolean>;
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
  /** `from` is missing for whichever copy comes first. */
  play: (game: LibraryGame, from?: StoreId) => void;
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
  /** The game whose menu is open, where, and what had the keyboard before. */
  const [menu, setMenu] = useState<{ id: string; at: MenuSpot; before: Element | null } | null>(null);
  const matches = searchGames(scan.games, query);
  const hasApps = notHidden(scan.games, shelves).some((game) => game.kind === 'app');
  // If the last app is uninstalled or a collection is deleted, its button goes away, so don't stay on it.
  const shelf = shelfToShow(view.shelf, hasApps, shelves);
  const collection = shelves.collections.find(({ id }) => id === shelf);
  const [editing, setEditing] = useState(false);
  const choosing = editing ? collection : undefined;
  /** While tidying up, the games that were hidden before. The rest stay in view once hidden, so that a slip is easy to put right. */
  const [tidying, setTidying] = useState<string[] | null>(null);
  const [played, setPlayed] = useState<PlayedFilter>('any');
  // While choosing, everything is there to choose from.
  const onIt = choosing ? notHidden(matches, shelves) : onShelf(matches, shelf, tidying ? { ...shelves, hidden: tidying } : shelves);
  // With nothing left to install, there is nothing to choose between.
  const hasMore = scan.games.some((game) => !game.installed);
  const installed = hasMore ? view.installed : 'any';
  // With one account there is nothing to choose between.
  const choices = people.length > 1 ? people : [];
  // An account that has been disconnected has no button to turn off.
  const owners = view.owners.filter((id) => choices.some((person) => person.id === id));
  const fromStores = byOwners(byStores(onIt, view.stores), owners);
  const installedOnes = byInstalled(fromStores, installed);
  const playedBy = (much: PlayedFilter) => installedOnes.filter((game) => fitsPlayed(game, much, now));
  const shown = sortGames(tidying ? playedBy(played) : installedOnes, layout.sort);
  const left = tidying ? notHidden(shown, shelves) : [];
  /** Games that would be here if they weren't hidden. */
  const outOfView = shelf === 'hidden' || tidying || onIt.length ? 0 : onShelf(matches, shelf, { ...shelves, hidden: [] }).length;
  const filtered = installed !== 'any' || view.stores.length > 0 || owners.length > 0;
  const limit = limitLine(view.stores, accounts, scan.storesWhole);
  const things = shelf === 'apps' ? 'apps' : 'games';
  const place = choosing ? '' : shelf === 'favourites' ? ' in Favourites' : collection ? ` in ${collection.name}` : shelf === 'hidden' ? ' in Hidden' : '';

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
    setTidying(null);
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
    setTidying(null);
    setEditing(!shelves.collections.some((known) => known.id === id));
    return true;
  };

  const edit = () => setEditing(true);

  const stopEditing = () => {
    setEditing(false);
    firstChip.current?.focus();
  };

  const tidy = () => {
    setPlayed('any');
    setTidying(shelves.hidden);
  };

  const stopTidying = () => {
    setTidying(null);
    firstChip.current?.focus();
  };

  const setHidden = useSteady((game: LibraryGame, on: boolean) => void change!.setHidden([game], on));
  /** For a card that is about to go away. Moves the keyboard's place to the next one. */
  const leave = (game: LibraryGame, idOf = cardId) => {
    const at = shown.indexOf(game);
    const next = shown[at + 1] ?? shown[at - 1];
    (next ? document.getElementById(idOf(next.id)) : firstChip.current)?.focus({ preventScroll: true });
  };
  const unhide = useSteady((game: LibraryGame) => {
    leave(game);
    void change!.setHidden([game], false, true);
  });

  const setFavourite = useSteady((game: LibraryGame, on: boolean) => {
    if (shelf === 'favourites' && !on) leave(game, starId);
    void change!.setFavourite(game, on);
  });
  const setAdded = useSteady((game: LibraryGame, added: boolean) => choosing && void change!.put(choosing.id, game, added));

  const openMenu = useSteady((game: LibraryGame, event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    // The Menu key has no pointer to open beside, so use what had the keyboard.
    const keyboard = event.button !== 2;
    const { left, bottom } = (event.target as HTMLElement).getBoundingClientRect();
    setMenu({ id: game.id, at: { x: keyboard ? left : event.clientX, y: keyboard ? bottom : event.clientY, keyboard }, before: document.activeElement });
  });
  const closeMenu = () => {
    if (menu?.before instanceof HTMLElement) menu.before.focus({ preventScroll: true });
    setMenu(null);
  };
  // Looked up each time, so that it's right after a scan.
  const menuGame = menu && shown.find(({ id }) => id === menu.id);
  // Its card can go away while it's open, and the menu shouldn't come back with it later.
  if (menu && !menuGame) setMenu(null);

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
    if (tidying && played !== 'any' && installedOnes.length) return `No ${things} fit that.`;
    if (outOfView) return `You’ve hidden all of the ${things} here.`;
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
          {shelves.hidden.length > 0 && shelfButton('hidden', 'Hidden')}
          {change && <NewCollection create={create} />}
          {change && collection && !choosing && !tidying && (
            <button type="button" className="link" onClick={edit}>
              Edit collection
            </button>
          )}
        </div>
        <div className="library-end">
          {change && !choosing && !tidying && shelf !== 'hidden' && (
            <button type="button" className="chip" data-show="tidy-up" onClick={tidy}>
              Tidy up
            </button>
          )}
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
      {change && tidying && <TidyUp played={played} setPlayed={setPlayed} count={(much) => playedBy(much).length} left={left.length} hideAll={() => void change.setHidden(left, true, true)} done={stopTidying} />}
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
        <div role="group" aria-label="Stores" data-show="stores">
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
            <GameCard key={game.id} game={game} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading="h2" lines={layout} favourite={shelves.favourites.includes(game.id)} setFavourite={change && setFavourite} added={tidying ? shelves.hidden.includes(game.id) : choosing?.games.includes(game.id)} setAdded={change && (tidying ? setHidden : choosing && setAdded)} choosing={tidying ? 'hide' : 'collection'} unhide={change && shelf === 'hidden' ? unhide : undefined} open={open} play={play} install={install} menu={openMenu} />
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
              {outOfView > 0 && (
                <button type="button" className="button" onClick={() => show('hidden')}>
                  Look in Hidden
                </button>
              )}
              <button type="button" className="button" onClick={clearQuery}>
                Clear search
              </button>
            </>
          ) : (
            <>
              <p>{emptyLine()}</p>
              {tidying && played !== 'any' ? (
                <button type="button" className="button" onClick={() => setPlayed('any')}>
                  Show all {things}
                </button>
              ) : outOfView > 0 ? (
                <button type="button" className="button" onClick={() => show('hidden')}>
                  Look in Hidden
                </button>
              ) : filtered ? (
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

      {menu && menuGame && (
        <GameMenu
          game={menuGame}
          at={menu.at}
          playing={menuGame.kind === 'game' && running.some(({ id }) => id === menuGame.id)}
          shelves={shelves}
          play={(from) => play(menuGame, from)}
          install={() => install(menuGame)}
          open={() => open(menuGame)}
          setFavourite={
            change &&
            ((on) => {
              if (shelf === 'favourites' && !on && !choosing) leave(menuGame);
              void change.setFavourite(menuGame, on);
            })
          }
          put={
            change &&
            ((id, on) => {
              if (shelf === id && !on && !choosing) {
                closeMenu();
                leave(menuGame);
              }
              void change.put(id, menuGame, on);
            })
          }
          setHidden={
            change &&
            ((on) => {
              // While tidying up, it stays in view.
              if (!tidying) leave(menuGame);
              void change.setHidden([menuGame], on, true);
            })
          }
          close={closeMenu}
        />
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
