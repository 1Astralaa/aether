import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { STORE_NAMES, type Collection, type CollectionRules, type LibraryGame, type LibraryScan, type OrderedList, type MarkColour, type MarkIcon, type RunningGame, type Shelves, type StoreAccount, type StoreId } from '../../shared/home';
import type { GroupId, LibraryLayout, SortId } from '../../shared/layout';
import { CustomisePanel } from '../components/Customise';
import { Chevron, Dropdown } from '../components/Dropdown';
import { EmptyPage } from '../components/Mascot';
import { EditCollection } from '../components/EditCollection';
import { EditSmart } from '../components/EditSmart';
import { TidyUp } from '../components/TidyUp';
import { GameCard } from '../components/GameCard';
import { CollectionMark } from '../components/CollectionMark';
import { DragGhost } from '../components/DragGhost';
import { GameMenu, type MenuSpot } from '../components/GameMenu';
import { LibraryChoices } from '../components/LibraryChoices';
import { NewCollection } from '../components/NewCollection';
import { notHidden, onShelf, shelfToShow, type ShelfId } from '../lib/collections';
import { byInstalled, byStores, hiddenLine, limitLine, searchGames, SORTS, sortGames, type GameProgress, type InstalledFilter } from '../lib/library';
import { byCollection, byMaker, byStore, GROUP_NAMES, type GameMakers, type Group } from '../lib/groups';
import { useDragging, type DropId } from '../lib/dragging';
import { resetLibrary } from '../lib/layout';
import { hasRules } from '../lib/smart';
import { Avatar } from '../components/People';
import { jumpKey, jumpTo } from '../lib/jump';
import type { GameRatings } from '../lib/reviews';
import { useSteady } from '../lib/steady';
import { byOwners, type NamedPerson } from '../lib/people';
import { fitsPlayed, PLAYED, type GameTags, type PlayedFilter } from '../lib/suggest';
import { LIBRARY_IDS } from '../lib/store';
import { PAGES } from './pages';

export interface LibraryView {
  shelf: ShelfId;
  installed: InstalledFilter;
  /** Tidy up uses it too. */
  played: PlayedFilter;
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
  /** One that fills itself. Gives its id. */
  createSmart: (name: string) => Promise<number | null>;
  setRules: (id: number, rules: CollectionRules) => Promise<boolean>;
  rename: (id: number, name: string) => Promise<boolean>;
  /** Gives it a colour and a small picture. Null takes one away. */
  mark: (id: number, colour: MarkColour | null, icon: MarkIcon | null) => Promise<boolean>;
  remove: (id: number) => Promise<boolean>;
  put: (id: number, game: LibraryGame, on: boolean) => Promise<boolean>;
  setPinned: (game: LibraryGame, on: boolean) => Promise<boolean>;
  /** Moves a game in one of the owner's lists, adds it, or takes it out with null. Taking it out offers Undo. */
  place: (list: OrderedList, game: LibraryGame, at: number | null) => Promise<boolean>;
  setNext: (game: LibraryGame, on: boolean) => Promise<boolean>;
  /** Adds a game that was dragged there, says so and offers Undo. */
  drop: (game: LibraryGame, onto: DropId) => void;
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
  /** For a smart collection's rules. Null until they are loaded. */
  tags: GameTags | null;
  /** To sort by. Null until it's loaded, and missing in the older version. */
  progress?: GameProgress | null;
  /** What the owner gave each game, to sort by. Missing in the older version. */
  ratings?: GameRatings;
  /** Opens what the owner has written. Missing in the older version. */
  openReviews?: () => void;
  /** Who made each game, for the headings. Null until it's loaded, and missing in the older version. */
  makers?: GameMakers | null;
  /** Missing in the older version, which has no favourites or collections. */
  change?: ShelfActions;
  view: LibraryView;
  setView: (view: LibraryView) => void;
  layout: LibraryLayout;
  setLayout: (layout: LibraryLayout) => void;
  /** False in the older version, where only the order can be changed. */
  canCustomise: boolean;
  /** `row` tells apart the same game under two headings. */
  open: (game: LibraryGame, row?: string) => void;
  /** `from` is missing for whichever copy comes first. */
  play: (game: LibraryGame, from?: StoreId) => void;
  install: (game: LibraryGame) => void;
  /** Asks first. Missing in the older version. */
  uninstall?: (game: LibraryGame) => void;
  goToSettings: () => void;
  /** How many there are to look back on. */
  pastRecaps: number;
  openRecaps: () => void;
  openDownloads: () => void;
  /** Opens What to play. Missing in the older version. */
  suggest?: () => void;
  /** Opens the page that compares two games, with this one if it's there. Missing in the older version. */
  compare?: (game?: LibraryGame) => void;
  /** Adding an .exe, and changing or removing one. Missing in the older version. */
  own?: OwnActions;
}

export interface OwnActions {
  add: () => void;
  edit: (game: LibraryGame) => void;
  remove: (game: LibraryGame) => void;
}

/** The button that opens What to play, Past recaps and more. */
export const LIBRARY_MORE_ID = 'library-more';

const FILTER_ID = 'library-filter';

const PANEL_ID = 'customise-library';

export function Library({ scan, accounts, people, running, now, query, clearQuery, shelves, tags, progress, ratings, openReviews, makers, change, view, setView, layout, setLayout, canCustomise, open, play, install, uninstall, goToSettings, pastRecaps, openRecaps, openDownloads, suggest, compare, own }: Props) {
  const firstChip = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [customising, setCustomising] = useState(false);
  /** The game whose menu is open, where, what had the keyboard before, and its card. */
  const [menu, setMenu] = useState<{ id: string; at: MenuSpot; before: Element | null; card: HTMLElement | null } | null>(null);
  const hasOwn = scan.games.some((game) => game.own);
  // Once the last file is removed, its button goes away, so don't stay on it.
  const stores = view.stores.filter((id) => id !== 'own' || hasOwn);
  const matches = searchGames(scan.games, query);
  const hasApps = notHidden(scan.games, shelves).some((game) => game.kind === 'app');
  // If the last app is uninstalled or a collection is deleted, its button goes away, so don't stay on it.
  const shelf = shelfToShow(view.shelf, hasApps, shelves);
  const collection = shelves.collections.find(({ id }) => id === shelf);
  const [editing, setEditing] = useState(false);
  const choosing = editing && !collection?.rules ? collection : undefined;
  /** A smart one shows the games that fit while its rules are chosen. */
  const ruling = editing && collection?.rules ? collection : undefined;
  /** While tidying up, the games that were hidden before. The rest stay in view once hidden, so that a slip is easy to put right. */
  const [tidying, setTidying] = useState<string[] | null>(null);
  const { played } = view;
  const setPlayed = (played: PlayedFilter) => setView({ ...view, played });
  // While choosing, everything is there to choose from.
  const onIt = choosing ? notHidden(matches, shelves) : onShelf(matches, shelf, tidying ? { ...shelves, hidden: tidying } : shelves);
  // With nothing left to install, there is nothing to choose between.
  const hasMore = scan.games.some((game) => !game.installed);
  const installed = hasMore ? view.installed : 'any';
  // With one account there is nothing to choose between.
  const choices = people.length > 1 ? people : [];
  // An account that has been disconnected has no button to turn off.
  const owners = view.owners.filter((id) => choices.some((person) => person.id === id));
  const fromStores = byOwners(byStores(onIt, stores), owners);
  const installedOnes = byInstalled(fromStores, installed);
  const byPlayed = (games: LibraryGame[], much = played) => games.filter((game) => fitsPlayed(game, much, now));
  const shown = sortGames(byPlayed(installedOnes), layout.sort, progress ?? undefined, ratings);
  /** Null while there are no headings. Choosing games needs each one only once, and inside a collection there is nothing to split by collection. */
  const headings = (): Group[] | null => {
    if (!canCustomise || choosing || tidying) return null;
    if (layout.group === 'store') return byStore(shown, stores);
    if (layout.group === 'collection') return collection ? null : byCollection(shown, shelves.collections);
    return layout.group === 'maker' && makers ? byMaker(shown, makers) : null;
  };
  const groups = headings();
  const left = tidying ? notHidden(shown, shelves) : [];
  /** Games that would be here if they weren't hidden. */
  const outOfView = shelf === 'hidden' || tidying || onIt.length ? 0 : onShelf(matches, shelf, { ...shelves, hidden: [] }).length;
  const filtered = installed !== 'any' || played !== 'any' || stores.length > 0 || owners.length > 0;
  /** Each filter that is on, and what turns it off. */
  const chosen: { id: string; label: string; off: Partial<LibraryView> }[] = [
    ...(installed === 'any' ? [] : [{ id: 'installed', label: installed === 'yes' ? 'Installed' : 'Not installed', off: { installed: 'any' as const } }]),
    ...(played === 'any' ? [] : [{ id: 'played', label: PLAYED[played], off: { played: 'any' as const } }]),
    ...stores.map((id) => ({ id, label: STORE_NAMES[id], off: { stores: stores.filter((other) => other !== id) } })),
    ...choices.filter(({ id }) => owners.includes(id)).map(({ id, label }) => ({ id: `account-${id}`, label, off: { owners: owners.filter((other) => other !== id) } })),
  ];
  const canTidy = change && !editing && !tidying && shelf !== 'hidden';
  const limit = limitLine(stores, accounts, scan.storesWhole);
  const things = shelf === 'apps' ? 'apps' : 'games';
  const place = choosing ? '' : shelf === 'favourites' ? ' in Favourites' : collection ? ` in ${collection.name}` : shelf === 'hidden' ? ' in Hidden' : '';

  const clearFilters = () => {
    setView({ ...view, installed: 'any', played: 'any', stores: [], owners: [] });
    // The button that was pressed goes away, so keep the keyboard's place.
    firstChip.current?.focus();
  };

  const close = () => {
    setCustomising(false);
    document.getElementById(LIBRARY_MORE_ID)?.focus();
  };

  const toPanel = () => document.querySelector<HTMLElement>(`#${PANEL_ID} button`)?.focus();
  // The menu that opened it has gone, so the keyboard starts from here.
  useEffect(() => {
    if (customising) toPanel();
  }, [customising]);
  const customise = () => {
    setCustomising(true);
    toPanel();
  };

  const show = (id: ShelfId) => {
    // What was chosen for tidying up goes with it.
    setView({ ...view, shelf: id, played: tidying ? 'any' : played });
    setEditing(false);
    setTidying(null);
  };

  const { dragging, ghost, place: placeGhost, press } = useDragging((id, onto) => {
    const game = scan.games.find((one) => one.id === id);
    if (game) change?.drop(game, onto);
  });
  const dragged = dragging && scan.games.find(({ id }) => id === dragging.id);
  const canDrag = change && !editing && !tidying && shelf !== 'hidden';
  const startDrag = (event: PointerEvent<HTMLElement>) => {
    const cover = (event.target as HTMLElement).closest('.card-open');
    const game = cover && shown.find(({ id }) => id === cover.closest<HTMLElement>('[data-game]')?.dataset.game);
    if (game) press(game.id, event);
  };

  const shelfButton = (id: ShelfId, label: string, made?: Collection) => (
    <button key={id} type="button" ref={id === 'all' ? firstChip : undefined} className="chip" data-drop={id === 'favourites' || (typeof id === 'number' && !made?.rules) ? id : undefined} data-over={dragging?.over === id || undefined} aria-pressed={shelf === id} onClick={() => show(id)}>
      {made && <CollectionMark collection={made} />}
      {label} <span>{onShelf(matches, id, shelves).length}</span>
    </button>
  );

  const create = async (name: string, smart: boolean) => {
    const id = await (smart ? change!.createSmart(name) : change!.create(name, null));
    if (id === null) return false;
    // Everything shows, so that any game can be chosen.
    setView({ shelf: id, installed: 'any', played: 'any', stores: [], owners: [] });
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

  const tidy = () => setTidying(shelves.hidden);

  const stopTidying = () => {
    setPlayed('any');
    setTidying(null);
    firstChip.current?.focus();
  };

  const setHidden = useSteady((game: LibraryGame, on: boolean) => void change!.setHidden([game], on));
  /** For a card that is about to go away. Moves the keyboard's place to the next one. */
  const leave = (game: LibraryGame, part = '.card-open') => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>('[data-game]') ?? [])];
    // A game can be under two headings, so this starts from the card that was used.
    const mine = all.filter((card) => card.dataset.game === game.id);
    const at = all.indexOf(mine.find((card) => card === menu?.card || card.contains(document.activeElement)) ?? mine[0]!);
    const other = (card: HTMLElement) => card.dataset.game !== game.id;
    const next = all.slice(at + 1).find(other) ?? all.slice(0, Math.max(at, 0)).findLast(other);
    (next?.querySelector<HTMLElement>(part) ?? firstChip.current)?.focus({ preventScroll: true });
  };
  const unhide = useSteady((game: LibraryGame) => {
    leave(game);
    void change!.setHidden([game], false, true);
  });

  const setFavourite = useSteady((game: LibraryGame, on: boolean) => {
    if (shelf === 'favourites' && !on) leave(game, '.star');
    void change!.setFavourite(game, on);
  });
  const setAdded = useSteady((game: LibraryGame, added: boolean) => choosing && void change!.put(choosing.id, game, added));

  const openMenu = useSteady((game: LibraryGame, event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    // The Menu key has no pointer to open beside, so use what had the keyboard.
    const keyboard = event.button !== 2;
    const { left, bottom } = (event.target as HTMLElement).getBoundingClientRect();
    setMenu({ id: game.id, at: { x: keyboard ? left : event.clientX, y: keyboard ? bottom : event.clientY, keyboard }, before: document.activeElement, card: (event.target as HTMLElement).closest<HTMLElement>('[data-game]') });
  });
  const closeMenu = () => {
    if (menu?.before instanceof HTMLElement) menu.before.focus({ preventScroll: true });
    setMenu(null);
  };
  /** The heading that the card with the menu is under. */
  const menuRow = () => {
    const group = menu?.card?.closest<HTMLElement>('[data-group]')?.dataset.group;
    return group && `${group}-`;
  };
  // Looked up each time, so that it's right after a scan.
  const menuGame = menu && shown.find(({ id }) => id === menu.id);
  // Its card can go away while it's open, and the menu shouldn't come back with it later.
  if (menu && !menuGame) setMenu(null);

  /** Whether the pointer is choosing the order or the headings, and not the keyboard. */
  const pointing = useRef(false);
  const byName = layout.sort === 'name' || layout.sort === 'reverse';
  const jump = useSteady((event: KeyboardEvent) => {
    const letter = menu ? null : jumpKey(event);
    if (!letter || !list.current) return;
    const cards = [...list.current.querySelectorAll('[data-game]')];
    const inOrder = groups ? groups.flatMap(({ games }) => games) : shown;
    const at = jumpTo(letter, inOrder.map(({ name }) => name), cards.findIndex((card) => card.contains(document.activeElement)));
    // While choosing games, only a card's button can have the keyboard.
    const card = at === null ? null : cards[at]?.querySelector<HTMLElement>('.card-open:not([tabindex="-1"]), .library-text .button');
    if (!card) return;
    event.preventDefault();
    card.focus({ preventScroll: true });
    card.closest('li')!.scrollIntoView({ block: 'center' });
  });
  useEffect(() => {
    if (!byName) return;
    window.addEventListener('keydown', jump);
    return () => window.removeEventListener('keydown', jump);
  }, [byName, jump]);

  const installedButton = (id: InstalledFilter, label: string) => (
    <button type="button" className="chip" aria-pressed={installed === id} onClick={() => setView({ ...view, installed: installed === id ? 'any' : id })}>
      {label} <span>{byPlayed(byInstalled(fromStores, id)).length}</span>
    </button>
  );

  const playedButton = (id: Exclude<PlayedFilter, 'any'>) => (
    <button key={id} type="button" className="chip" aria-pressed={played === id} onClick={() => setPlayed(played === id ? 'any' : id)}>
      {PLAYED[id]} <span>{byPlayed(installedOnes, id).length}</span>
    </button>
  );

  const filterGroup = (title: string, buttons: ReactNode) => (
    <div role="group" aria-label={title}>
      <h2>{title}</h2>
      <div>{buttons}</div>
    </div>
  );

  const storeButton = (id: StoreId) => {
    const chosen = stores.includes(id);
    const next = chosen ? stores.filter((other) => other !== id) : [...stores, id];
    return (
      <button key={id} type="button" className="chip" aria-pressed={chosen} onClick={() => setView({ ...view, stores: next })}>
        {STORE_NAMES[id]} <span>{byPlayed(byInstalled(byOwners(byStores(onIt, [id]), owners), installed)).length}</span>
      </button>
    );
  };

  const ownerButton = ({ id, picture, label }: NamedPerson) => {
    const chosen = owners.includes(id);
    return (
      <button key={id} type="button" className="chip chip-person" aria-pressed={chosen} onClick={() => setView({ ...view, owners: chosen ? owners.filter((other) => other !== id) : [...owners, id] })}>
        <Avatar picture={picture} label={label} />
        <span className="person-name">{label}</span> <span>{byPlayed(byInstalled(byOwners(byStores(onIt, stores), [id]), installed)).length}</span>
      </button>
    );
  };

  const emptyLine = () => {
    if (played !== 'any' && installedOnes.length) return `No ${things} fit ${chosen.length > 1 ? 'those filters' : `“${PLAYED[played]}”`}.`;
    if (outOfView) return `You’ve hidden all of the ${things} here.`;
    if (owners.length && !fromStores.length) return `No ${things} on ${owners.length > 1 ? 'those accounts' : 'that account'} to show.`;
    if (stores.length && !fromStores.length) {
      const names = stores.map((id) => (id === 'own' ? 'your own files' : STORE_NAMES[id]));
      return `No ${things} from ${new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(names)} to show.`;
    }
    if (!filtered && shelf === 'favourites') return 'No favourites yet. Press the star on any game to add it.';
    if (!filtered && collection?.rules) return hasRules(collection.rules) ? 'None of your games fit these rules right now. Any that do later will appear here.' : 'This smart collection has no rules yet. Choose some, and it fills itself.';
    if (!filtered && collection) return 'Nothing here yet. Edit this collection to choose its games.';
    if (installed === 'yes') return 'None of these are installed.';
    if (installed === 'no') return 'All of these are installed.';
    if (scan.storesHidden.length) return `${hiddenLine(scan.storesHidden)}.`;
    if (!scan.storesFound.length) return 'Aether couldn’t find any stores on this PC. If one is installed, open it once, then scan again.';
    return 'No installed games found. Install one from Steam, Epic, GOG, Xbox or Riot and it will appear here, or add your own.';
  };

  const cards = (games: LibraryGame[], group?: Group) => (
    <ul className={layout.style === 'list' ? 'library-list' : 'library-grid'} data-size={layout.size}>
      {games.map((game) => (
        <GameCard key={game.id} game={game} row={group && `${group.id}-`} progress={layout.sort === 'closest' && progress ? (progress.get(game.id) ?? null) : undefined} rating={layout.sort === 'rated' && ratings ? (ratings.get(game.id) ?? null) : undefined} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading={group ? 'h3' : 'h2'} lines={layout} favourite={shelves.favourites.includes(game.id)} setFavourite={change && setFavourite} added={tidying ? shelves.hidden.includes(game.id) : choosing?.games.includes(game.id)} setAdded={change && (tidying ? setHidden : choosing && setAdded)} choosing={tidying ? 'hide' : 'collection'} unhide={change && shelf === 'hidden' ? unhide : undefined} open={open} play={play} install={install} menu={openMenu} />
      ))}
    </ul>
  );

  return (
    <main className="wide" data-dragging={dragged ? true : undefined}>
      <h1 className="unseen">Library</h1>
      <div className="library-tools">
        <div role="group" aria-label="Collections" className="shelves" data-show="shelves">
          {shelfButton('all', 'All games')}
          {change && shelfButton('favourites', 'Favourites')}
          {shelves.collections.map((one) => shelfButton(one.id, one.name, one))}
          {hasApps && shelfButton('apps', 'Apps')}
          {shelves.hidden.length > 0 && shelfButton('hidden', 'Hidden')}
          {change && <NewCollection create={create} canBeSmart />}
          {change && collection && !editing && !tidying && (
            <button type="button" className="link" onClick={edit}>
              {collection.rules ? 'Edit rules' : 'Edit collection'}
            </button>
          )}
        </div>
        <div className="library-end">
          <Dropdown
            id={FILTER_ID}
            title="Filter"
            data-show="stores"
            className="filter-panel"
            label={
              <>
                Filter{' '}
                {chosen.length > 0 && (
                  <span className="filter-count">
                    {chosen.length}
                    <span className="unseen"> on</span>
                  </span>
                )}
              </>
            }
          >
            {() => (
              <>
                {hasMore && filterGroup('Installed or not', <>{installedButton('yes', 'Installed')}{installedButton('no', 'Not installed')}</>)}
                {filterGroup('How much you’ve played', (Object.keys(PLAYED) as (keyof typeof PLAYED)[]).map(playedButton))}
                {filterGroup('Stores', [...LIBRARY_IDS, ...(hasOwn ? ['own' as const] : [])].map(storeButton))}
                {choices.length > 0 && filterGroup('Accounts', choices.map(ownerButton))}
              </>
            )}
          </Dropdown>
          {canCustomise && (
            <div className="sort" data-show="headings">
              <select
                aria-label="Split your library under headings"
                value={layout.group}
                onPointerDown={() => (pointing.current = true)}
                onKeyDown={() => (pointing.current = false)}
                onChange={(event) => {
                  setLayout({ ...layout, group: event.target.value as GroupId });
                  if (pointing.current) event.target.blur();
                }}
              >
                {Object.entries(GROUP_NAMES).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <Chevron />
            </div>
          )}
          <div className="sort" data-show="sort">
            <select
              aria-label="Sort by"
              value={layout.sort}
              onPointerDown={() => (pointing.current = true)}
              onKeyDown={() => (pointing.current = false)}
              onChange={(event) => {
                setLayout({ ...layout, sort: event.target.value as SortId });
                // Otherwise the next letter would choose another order, instead of going to a game.
                if (pointing.current) event.target.blur();
              }}
            >
              {Object.entries(SORTS).filter(([id]) => (id !== 'closest' || progress !== undefined) && (id !== 'rated' || ratings !== undefined)).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <Chevron />
          </div>
          <Dropdown id={LIBRARY_MORE_ID} title="More" data-show="tidy-up" className="more-panel" label="More">
            {(shut) => {
              const item = (label: string, act: () => void, count?: number) => (
                <button
                  type="button"
                  onClick={() => {
                    // First, because this puts the keyboard back, and what it does can move it on.
                    shut();
                    act();
                  }}
                >
                  {label} {count !== undefined && <span>{count}</span>}
                </button>
              );
              return (
                <>
                  {own && item('Add a game or app', own.add)}
                  {suggest && item(PAGES.suggest.title, suggest)}
                  {compare && item(PAGES.compare.title, () => compare())}
                  {item(PAGES.downloads.title, openDownloads)}
                  {openReviews && item(PAGES.reviews.title, openReviews)}
                  {pastRecaps > 0 && item('Past recaps', openRecaps, pastRecaps)}
                  {canTidy && item('Tidy up', tidy)}
                  {canCustomise && item('Customise', customise)}
                </>
              );
            }}
          </Dropdown>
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
          mark={(colour, icon) => void change.mark(choosing.id, colour, icon)}
          remove={async () => {
            if (await change.remove(choosing.id)) stopEditing();
          }}
          done={stopEditing}
        />
      )}
      {change && ruling && (
        <EditSmart
          key={ruling.id}
          collection={ruling}
          library={notHidden(scan.games, shelves)}
          tags={tags}
          now={now}
          rename={(name) => change.rename(ruling.id, name)}
          mark={(colour, icon) => void change.mark(ruling.id, colour, icon)}
          setRules={(rules) => change.setRules(ruling.id, rules)}
          remove={async () => {
            if (await change.remove(ruling.id)) stopEditing();
          }}
          done={stopEditing}
        />
      )}
      {change && tidying && <TidyUp played={played} setPlayed={setPlayed} count={(much) => byPlayed(installedOnes, much).length} left={left.length} hideAll={() => void change.setHidden(left, true, true)} done={stopTidying} />}
      {filtered && (
        <div role="group" aria-label="Filters that are on" className="filters-on">
          {chosen.map(({ id, label, off }) => (
            <button
              key={id}
              type="button"
              className="chip chip-opens"
              aria-label={`Remove filter: ${label}`}
              onClick={() => {
                setView({ ...view, ...off });
                // This button goes away, so keep the keyboard's place.
                document.getElementById(FILTER_ID)?.focus({ preventScroll: true });
              }}
            >
              <span className="person-name">{label}</span>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
              </svg>
            </button>
          ))}
          <button type="button" className="link" aria-label="Clear filters" onClick={clearFilters}>
            Clear
          </button>
        </div>
      )}
      {limit && <p className="library-limit">{limit}</p>}

      {shown.length ? (
        <div ref={list} onPointerDown={canDrag ? startDrag : undefined} onDragStart={(event) => event.preventDefault()}>
          {groups
            ? groups.map((group) => (
                <section key={group.id} className="library-group" data-group={group.id} aria-label={group.title}>
                  <h2>
                    {group.collection && <CollectionMark collection={group.collection} />}
                    {group.title} <span>{group.games.length}</span>
                  </h2>
                  {cards(group.games, group)}
                </section>
              ))
            : cards(shown)}
        </div>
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
                !editing && (
                  <button type="button" className="button" onClick={edit}>
                    {collection.rules ? 'Edit rules' : 'Edit collection'}
                  </button>
                )
              ) : shelf === 'favourites' ? (
                <button type="button" className="button" onClick={() => show('all')}>
                  Show all games
                </button>
              ) : (
                <>
                  <button type="button" className="button" onClick={goToSettings}>
                    Open Settings
                  </button>
                  {own && shelf === 'all' && (
                    <button type="button" className="button" onClick={own.add}>
                      Add a game or app
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </EmptyPage>
      )}

      {dragged && <DragGhost game={dragged} ghost={ghost} place={placeGhost} />}

      {menu && menuGame && (
        <GameMenu
          game={menuGame}
          at={menu.at}
          playing={menuGame.kind === 'game' && running.some(({ id }) => id === menuGame.id)}
          shelves={shelves}
          play={(from) => play(menuGame, from)}
          install={() => install(menuGame)}
          uninstall={uninstall && menuGame.uninstallFrom?.length ? () => uninstall(menuGame) : undefined}
          open={() => open(menuGame, menuRow())}
          compare={compare && menuGame.kind === 'game' ? () => compare(menuGame) : undefined}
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
              if (!on && (shelf === id ? !choosing : menuRow() === `collection-${id}-`)) {
                closeMenu();
                leave(menuGame);
              }
              void change.put(id, menuGame, on);
            })
          }
          setPinned={change && ((on) => void change.setPinned(menuGame, on))}
          setNext={change && menuGame.kind === 'game' ? (on) => void change.setNext(menuGame, on) : undefined}
          setHidden={
            change &&
            ((on) => {
              // While tidying up, it stays in view.
              if (!tidying) leave(menuGame);
              void change.setHidden([menuGame], on, true);
            })
          }
          edit={own && menuGame.own ? () => own.edit(menuGame) : undefined}
          remove={
            own && menuGame.own
              ? () => {
                  leave(menuGame);
                  own.remove(menuGame);
                }
              : undefined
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
