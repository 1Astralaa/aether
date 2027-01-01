import { useState, type ReactNode } from 'react';
import { type GameNews, type GamePost, type HomeData, type LibraryGame, type RunningGame, type Shelves, type StoreGame } from '../../shared/home';
import { DEFAULT_LAYOUT, type HomeLayout, type HomeRowId } from '../../shared/layout';
import { CustomiseButton, CustomisePanel } from '../components/Customise';
import { Critter } from '../components/Critter';
import { GameCard } from '../components/GameCard';
import { GameRow } from '../components/GameRow';
import { MiniGames, type MiniGameProps } from '../components/MiniGames';
import { OrderedRow } from '../components/OrderedRow';
import { LastPlayed } from '../components/LastPlayed';
import { PostCard } from '../components/PostCard';
import { RowChoices } from '../components/RowChoices';
import { StoreCard } from '../components/StoreCard';
import { Switch } from '../components/Switch';
import { priceLine } from '../lib/store';
import { notHidden } from '../lib/collections';
import { appsRow, cheapest, checkedLine, favouritesRow, greeting, lastGame, libraryRow, mostPlayedRow, newRow, pinnedRow, storeRow, unplayedRow, weekLine } from '../lib/home';
import { ROW_NAMES, showRow, showsRow } from '../lib/layout';
import { gameNewsEmpty, gameNewsNote, postsToShow } from '../lib/game-news';
import type { NamedPerson } from '../lib/people';
import { useSteady } from '../lib/steady';
import { PAGES, SUGGEST_ID, type PageId } from './pages';

interface Props {
  data: HomeData;
  now: Date;
  /** The owner's name, if they gave one. */
  name: string | null;
  /** Whether Nimbus is showing what's new, and so isn't here. */
  nimbusAway: boolean;
  people: NamedPerson[];
  running: RunningGame[];
  /** Missing in the older version, which has none. */
  news?: { found: GameNews; online: boolean; asking: boolean; refresh: () => void; open: (post: GamePost) => void };
  shelves: Shelves;
  /** Missing in the older version, which has no favourites. */
  setFavourite?: (game: LibraryGame, on: boolean) => void;
  /** Changes what to play next. Missing in the older version. */
  placeNext?: (game: LibraryGame, at: number | null) => Promise<boolean>;
  miniGames: MiniGameProps;
  /** Says where to find the mini games again. */
  miniGamesHidden: () => void;
  layout: HomeLayout;
  /** Missing in the older version, where Home can't be changed. */
  setLayout?: (layout: HomeLayout) => void;
  go: (page: PageId) => void;
  /** Opens What to play. Missing in the older version. */
  suggest?: () => void;
  /** `row` is there for a row that can show the same game as another. */
  open: (game: LibraryGame, row?: string) => void;
  openInStore: (game: StoreGame) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
}

const PANEL_ID = 'customise-home';

export function Home({ data, now, name, nimbusAway, people, running, news, shelves, setFavourite, placeNext, miniGames, miniGamesHidden, layout, setLayout, go, suggest, open, openInStore, play, install }: Props) {
  const [customising, setCustomising] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const { store } = data;
  const library = notHidden(data.library, shelves);
  const gameCount = library.filter((game) => game.kind === 'game').length;

  const favourite = useSteady((game: LibraryGame, on: boolean) => setFavourite?.(game, on));

  const gameCards = (games: LibraryGame[], row?: string) =>
    games.map((game) => (
      <GameCard key={game.id} game={game} row={row} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading="h3" favourite={shelves.favourites.includes(game.id)} setFavourite={setFavourite && favourite} open={open} play={play} install={install} />
    ));

  const last = lastGame(library, running);
  const lastRunning = running.find(({ id }) => id === last?.id);

  const pinned = pinnedRow(library, shelves.pinned);
  const next = pinnedRow(library, shelves.next);
  const arrived = newRow(library, now);
  // With nothing in some rows they aren't there, except while choosing rows, when they say what goes there.
  const shown = layout.rows.filter(({ row, show }) => show && (customising || (row === 'pinned' ? pinned.length > 0 : row === 'next' ? next.length > 0 || ordering : row === 'games' ? library.length > 0 : row !== 'new' || arrived.length > 0)));
  const busy = running.some(({ id }) => data.library.find((game) => game.id === id)?.kind !== 'app');
  // The mascot lives on top of the game played last when that is at the top, and is beside the greeting when it isn’t.
  const peeks = layout.greeting && last !== undefined && shown[0]?.row === 'last';

  const rows: Record<HomeRowId, () => ReactNode> = {
    pinned: () => (
      <GameRow key="pinned" title={ROW_NAMES.pinned} empty="Nothing pinned yet. Open a game’s page and press Pin to Home.">
        {gameCards(pinned, 'pinned-')}
      </GameRow>
    ),
    last: () =>
      last ? (
        <LastPlayed key="last" title={lastRunning ? 'Playing now' : ROW_NAMES.last} game={last} now={now} running={lastRunning} mascot={peeks && !nimbusAway} busy={busy} open={open} play={() => play(last)} install={() => install(last)} />
      ) : (
        <GameRow key="last" title={ROW_NAMES.last} empty="Nothing played yet. The last game you play will appear here.">
          {[]}
        </GameRow>
      ),
    next: () => (
      <OrderedRow key="next" title={ROW_NAMES.next} called="Play next" data-show="next" all={shelves.next} games={next} library={library.filter(({ kind }) => kind === 'game')} place={placeNext} editing={ordering} setEditing={setOrdering} empty="Nothing lined up yet. Right-click a game in your library and press Add to Play next, or choose some here.">
        {gameCards(next, 'next-')}
      </OrderedRow>
    ),
    games: () => <MiniGames key="games" {...miniGames} library={library} shelves={shelves} running={running} now={now} hide={setLayout && hideGames} open={open} play={play} install={install} />,
    stores: () => (
      <GameRow
        key="stores"
        title={ROW_NAMES.stores}
        note={store ? checkedLine(store.checkedAt, now) : undefined}
        link={{ label: 'Open Store', go: () => go('store') }}
        empty={
          store
            ? 'Nothing new to show.'
            : 'Games you don’t own appear here once the Store has loaded. Aether needs to be Online for that.'
        }
      >
        {storeRow(store?.games ?? []).map((game) => {
          const best = cheapest(game.prices)!;
          return <StoreCard key={game.id} game={game} pence={best.pence} line={priceLine(game)} open={openInStore} />;
        })}
      </GameRow>
    ),
    library: () => (
      <GameRow
        key="library"
        title={ROW_NAMES.library}
        link={{ label: gameCount ? `See all ${gameCount}` : 'Open library', go: () => go('library') }}
        empty="No installed games found. Games you install will appear here."
      >
        {gameCards(libraryRow(library))}
      </GameRow>
    ),
    new: () => (
      <GameRow key="new" title={ROW_NAMES.new} note="In the last 30 days" empty="Nothing new yet. Games you buy or claim from now on will appear here for 30 days.">
        {gameCards(arrived, 'new-')}
      </GameRow>
    ),
    favourites: () => (
      <GameRow key="favourites" title={ROW_NAMES.favourites} empty="No favourites yet. Press the star on any game to add it.">
        {gameCards(favouritesRow(library, shelves.favourites), 'favourites-')}
      </GameRow>
    ),
    news: () =>
      news && (
        <GameRow
          key="news"
          title={ROW_NAMES.news}
          note={gameNewsNote(news.found, now)}
          link={news.online && !news.asking ? { label: 'Refresh', go: news.refresh } : undefined}
          empty={gameNewsEmpty(news.found, news.online, news.asking)}
        >
          {postsToShow(news.found.posts, library).map(({ post, game }) => (
            <PostCard key={post.id} post={post} game={game} now={now} open={() => news.open(post)} />
          ))}
        </GameRow>
      ),
    most: () => (
      <GameRow key="most" title={ROW_NAMES.most} empty="No playtime recorded yet. Games appear here once their store has counted some.">
        {gameCards(mostPlayedRow(library), 'most-')}
      </GameRow>
    ),
    unplayed: () => (
      <GameRow key="unplayed" title={ROW_NAMES.unplayed} empty="Nothing here. Every game with a record has been played.">
        {gameCards(unplayedRow(library), 'unplayed-')}
      </GameRow>
    ),
    apps: () => (
      <GameRow key="apps" title={ROW_NAMES.apps} empty="No installed apps found. Apps from your stores, such as Blender on Steam, will appear here, and so will any you add yourself.">
        {gameCards(appsRow(library), 'apps-')}
      </GameRow>
    ),
  };

  const hideGames = () => {
    setLayout?.(showRow<HomeRowId, HomeLayout>(layout, 'games', false));
    miniGamesHidden();
    document.querySelector<HTMLElement>(`[aria-controls="${PANEL_ID}"]`)?.focus({ preventScroll: true });
  };

  const close = () => {
    setCustomising(false);
    // The button that was pressed goes away, so keep the keyboard's place.
    document.querySelector<HTMLElement>(`[aria-controls="${PANEL_ID}"]`)?.focus();
  };

  return (
    <main className="home">
      <div className="home-head">
        {layout.greeting && !peeks && !nimbusAway && <Critter now={now} busy={busy} />}
        <div className="greeting">
          <h1 className={layout.greeting ? undefined : 'unseen'}>{layout.greeting ? greeting(now, name) : 'Home'}</h1>
          {layout.greeting && <p>{weekLine(data.library, now, showsRow(layout, 'last'))}</p>}
        </div>
        <div className="home-buttons">
          {suggest && (
            <button type="button" className="chip" id={SUGGEST_ID} onClick={suggest}>
              {PAGES.suggest.title}
            </button>
          )}
          {setLayout && <CustomiseButton open={customising} panel={PANEL_ID} toggle={() => setCustomising(!customising)} />}
        </div>
      </div>

      <div className="home-body" data-customising={customising}>
        {setLayout && (
          <CustomisePanel id={PANEL_ID} open={customising} page="Home" note="Choose what Home shows and in what order. Changes are saved as you make them." reset={() => setLayout(DEFAULT_LAYOUT.home)} close={close}>
            <RowChoices page={layout} names={ROW_NAMES} change={setLayout}>
              <li>
                <span>Greeting</span>
                <Switch label="Show Greeting" on={layout.greeting} change={(greeting) => setLayout({ ...layout, greeting })} />
              </li>
            </RowChoices>
          </CustomisePanel>
        )}

        <div className="home-rows">
          {shown.map(({ row }) => rows[row]())}
          {!shown.length && <p className="row-empty">Home has no rows. Press Customise to choose some.</p>}
        </div>
      </div>
    </main>
  );
}
