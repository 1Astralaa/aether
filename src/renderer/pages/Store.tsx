import { useEffect, useMemo, useRef, useState } from 'react';
import { STORE_NAMES, type HomeData, type LibraryGame, type StoreGame, type StoreId } from '../../shared/home';
import { GameRow } from '../components/GameRow';
import { StoreCard } from '../components/StoreCard';
import { EmptyPage } from '../components/Mascot';
import { nameList } from '../lib/game';
import { checkedLine } from '../lib/home';
import { bestPrice, PRICE_LIMITS, shopGames, soldOn, STORE_IDS, storeLines, viewedGames } from '../lib/store';
import { readTags, TAG_GROUPS, tagsFor } from '../lib/tags';

export const STORE_TITLE_ID = 'store-title';

export interface StoreView {
  /** Only show games from these stores. Empty means all of them. */
  chosen: StoreId[];
  /** Only show games that more than one store sells. */
  several: boolean;
  /** Only show games with all of these tags. */
  tags: string[];
  /** Only show games that cost less than this many pounds. */
  under: number | null;
}

export const ALL_GAMES: StoreView = { chosen: [], several: false, tags: [], under: null };

export interface TaggedMore {
  /** The tags that were asked for. */
  tags: string[];
  /** The stores with more games that have them. */
  stores: StoreId[];
}

interface Props {
  library: LibraryGame[];
  store: HomeData['store'];
  now: Date;
  query: string;
  clearQuery: () => void;
  view: StoreView;
  setView: (view: StoreView) => void;
  online: boolean;
  /** Whether an answer from the stores is on its way. */
  asking: boolean;
  /** What went wrong last time, or empty. */
  problem: string;
  /** Loads the start of each store's list. `force` does it even if that was recent. */
  load: (force: boolean) => void;
  /** Loads the next games from these stores, or from every store if there are none. */
  more: (stores: StoreId[]) => void;
  search: (words: string) => void;
  /** Asks the stores for games with these tags. `next` carries on from the last ones. Missing if Aether can't. */
  findTagged: ((tags: string[], stores: StoreId[], next: boolean) => void) | undefined;
  taggedMore: TaggedMore | null;
  /** Changes each time the stores' lists are loaded. */
  loads: number;
  open: (game: StoreGame) => void;
  /** Empties the row of games the owner looked at last. Missing in the older version, which doesn't keep them. */
  forgetViewed?: () => void;
}

const names = (ids: StoreId[]) => ids.map((id) => STORE_NAMES[id]);

const TAGS_ID = 'store-tags';

const SHORTEST_SEARCH = 2;
/** Long enough that a name is only sent once the owner has stopped typing. */
const TYPING_PAUSE = 700;
/** Long enough to choose several tags before any are sent. */
const CHOOSING_PAUSE = 400;
/** The most tags the engine takes at once. */
const MOST_TAGS = 10;
/** When a page of games adds fewer than this, the rest are only loaded when asked. */
const ENOUGH = 8;

export function Store({ library, store, now, query, clearQuery, view, setView, online, asking, problem, load, more, search, findTagged, taggedMore, loads, open, forgetViewed }: Props) {
  const { chosen, several, under } = view;
  const [choosing, setChoosing] = useState(false);
  /** What was chosen when more games were last asked for, and how many were shown before. */
  const [before, setBefore] = useState<{ key: string; shown: number } | null>(null);
  const words = query.trim();
  // Going through every loaded game is only worth doing again when one of these has changed.
  const shown = useMemo(() => shopGames(store?.games ?? [], chosen, query, several, view.tags, under), [store, chosen, query, several, view.tags, under]);
  const onSeveral = useMemo(() => shopGames(store?.games ?? [], chosen, query, true, view.tags, under).length, [store, chosen, query, view.tags, under]);
  const typed = useMemo(() => readTags(words), [words]);
  // A search with other words in it is for a name, so asking for more games with its tags wouldn't help.
  const forName = words !== '' && (!typed.tags.length || typed.rest !== '');
  const key = !findTagged || forName ? '' : [...new Set([...view.tags, ...typed.tags])].slice(0, MOST_TAGS).toSorted().join();
  const tags = useMemo(() => (key ? key.split(',') : []), [key]);
  const haveMore = tags.length ? (taggedMore?.tags.join() === key ? taggedMore.stores : []) : words || view.tags.length ? [] : (store?.more ?? []);
  const canLoadMore = online && !problem && haveMore.some((id) => !chosen.length || chosen.includes(id));
  const choices = [key, under, ...chosen].join();
  // Some stores can't be asked for several tags at once, and none are asked for a price, so a page of theirs can have few games that fit.
  const few = (tags.length > 0 || under !== null) && before?.key === choices && shown.length - before.shown < ENOUGH;
  const byHand = several || few;
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!online || words.length < SHORTEST_SEARCH) return;
    const timer = setTimeout(() => {
      search(words.slice(0, 100));
      if (typed.tags.length && typed.rest.length >= SHORTEST_SEARCH) search(typed.rest.slice(0, 100));
    }, TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [online, words, typed, search, loads]);

  useEffect(() => {
    if (!online || !tags.length || !findTagged) return;
    const timer = setTimeout(() => findTagged(tags, chosen, false), words ? TYPING_PAUSE : CHOOSING_PAUSE);
    return () => clearTimeout(timer);
  }, [online, tags, chosen, findTagged, words, loads]);

  const loadMore = () => {
    setBefore({ key: choices, shown: shown.length });
    if (!tags.length) return more(chosen);
    findTagged?.(tags, chosen, true);
  };
  const latestLoadMore = useRef(loadMore);
  useEffect(() => {
    latestLoadMore.current = loadMore;
  });

  // Loads more shortly before the end comes into view. This runs again after each load, in case the end is still in view.
  useEffect(() => {
    // Few games are on several stores, so filling the page with them could mean asking for page after page. The owner asks instead.
    if (!canLoadMore || byHand || asking || !end.current) return;
    const watcher = new IntersectionObserver(([entry]) => entry?.isIntersecting && latestLoadMore.current(), {
      root: end.current.closest('.scroller'),
      // A whole window ahead, so that a tall one doesn't reach the end before they arrive.
      rootMargin: '100%',
    });
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [canLoadMore, byHand, asking, choices, store]);

  const viewed = useMemo(() => viewedGames(store), [store]);
  // Anything the owner looks for or chooses is about the games below, so the row steps aside.
  const untouched = !words && !several && !view.tags.length && !chosen.length && under === null;

  const choose = (id: StoreId) =>
    setView({ ...view, chosen: chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id] });

  const clear = () => {
    setView(ALL_GAMES);
    clearQuery();
  };

  const chooseTag = (id: string) => {
    if (view.tags.includes(id)) setView({ ...view, tags: view.tags.filter((other) => other !== id) });
    else if (view.tags.length < MOST_TAGS) setView({ ...view, tags: [...view.tags, id] });
  };

  const tagChip = ({ id, name }: { id: string; name: string }) => (
    <button key={id} type="button" className="chip" aria-pressed={view.tags.includes(id)} onClick={() => chooseTag(id)}>
      {name}
    </button>
  );

  const retry = () => {
    if (tags.length) findTagged?.(tags, chosen, false);
    if (words) search(words.slice(0, 100));
    if (!words && !tags.length) load(false);
  };

  const tile = (id: StoreId) => {
    const lines = storeLines(id, library, store?.games ?? null);
    const text = (
      <>
        <span className="store-name">{STORE_NAMES[id]}</span>
        {lines.map((line) => (
          <span key={line} className="store-line">
            {line}
          </span>
        ))}
      </>
    );
    // With no prices there is nothing to filter, so the stores are only listed.
    return (
      <li key={id}>
        {store ? (
          <button type="button" className="store-tile" aria-pressed={chosen.includes(id)} onClick={() => choose(id)}>
            {text}
          </button>
        ) : (
          <div className="store-tile">{text}</div>
        )}
      </li>
    );
  };

  const card = (game: StoreGame, row?: string) => (
    <StoreCard
      key={game.id}
      game={game}
      pence={bestPrice(game, chosen)!.pence}
      line={game.ownedOn.length ? `You own this on ${nameList(names(game.ownedOn))}` : names(soldOn(game)).join(', ')}
      row={row}
      open={open}
    />
  );

  const others = several || words !== '' || view.tags.length > 0 || chosen.length > 0;
  const emptyLine =
    under !== null
      ? `None of the games loaded so far are under £${under}${others ? ' and fit everything else you chose' : ''}.`
      : several
        ? `None of the games loaded so far are on more than one store${view.tags.length ? ' and have those tags' : ''}.`
        : words
          ? `No games match your search${view.tags.length ? ', tags' : ''} and chosen stores.`
          : view.tags.length
            ? `No games ${chosen.length ? 'from the stores you chose ' : ''}have ${view.tags.length === 1 ? 'that tag' : 'all of those tags'}.`
            : 'No games from the stores you chose.';

  return (
    <main className="wide store">
      <div className="store-head">
        <div>
          <h1 id={STORE_TITLE_ID} tabIndex={-1}>
            Store
          </h1>
          <p>{store ? `${checkedLine(store.checkedAt, now)}. Choose a store to see only its games.` : 'Real games and UK prices from the stores’ own sites.'}</p>
        </div>
        {online && store && (
          <button type="button" className="button" aria-disabled={asking} onClick={() => !asking && load(true)}>
            Refresh
          </button>
        )}
      </div>

      <ul className="store-tiles" aria-label="Stores">
        {STORE_IDS.map(tile)}
      </ul>

      {store && (
        <div className="store-filter">
          <button type="button" className="chip" aria-pressed={several} onClick={() => setView({ ...view, several: !several })}>
            On more than one store <span>{onSeveral}</span>
          </button>
          <div className="store-prices" role="group" aria-label="Price" data-show="price">
            {PRICE_LIMITS.map((pounds) => (
              <button key={pounds} type="button" className="chip" aria-pressed={under === pounds} onClick={() => setView({ ...view, under: under === pounds ? null : pounds })}>
                Under £{pounds}
              </button>
            ))}
          </div>
          {findTagged && (
            <button type="button" className="chip chip-opens" aria-expanded={choosing} aria-controls={TAGS_ID} onClick={() => setChoosing(!choosing)}>
              Tags
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M2 4.5 6 8.5 10 4.5" />
              </svg>
            </button>
          )}
          {!choosing && tagsFor(view.tags).map(tagChip)}
          {view.tags.length > 0 && (
            <button type="button" className="link" onClick={() => setView({ ...view, tags: [] })}>
              Clear tags
            </button>
          )}
          {several && <p>This only covers games loaded so far. Two stores’ copies are matched by name, so some may be missed.</p>}
        </div>
      )}

      {store && findTagged && (
        <div id={TAGS_ID} className="tag-panel" hidden={!choosing}>
          {TAG_GROUPS.map((group) => (
            <div key={group.name} role="group" aria-label={group.name}>
              <h2>{group.name}</h2>
              <div>{group.tags.map(tagChip)}</div>
            </div>
          ))}
          <p>Choose more than one to see games that have them all. Steam and GOG label their games in the most detail. Xbox gives broad types, and Epic gives none.</p>
        </div>
      )}

      {typed.tags.length > 0 && findTagged && (
        <p className="store-note">
          Showing games tagged {nameList(tagsFor(typed.tags).map(({ name }) => name))}
          {typed.rest ? ` with “${typed.rest}” in their name` : ''}, and any with “{words}” in their name.
        </p>
      )}

      {!online && <p className="store-note">Aether is Offline. {store ? 'These are the games it saved last time.' : 'Switch it to Online at the top to see games.'}</p>}

      {untouched && forgetViewed && viewed.length > 0 && (
        <div className="store-viewed" data-show="viewed">
          <GameRow
            title="Recently viewed"
            link={{
              label: 'Clear',
              go: () => {
                document.getElementById(STORE_TITLE_ID)?.focus();
                forgetViewed();
              },
            }}
            empty={null}
          >
            {viewed.map((game) => card(game, 'viewed-'))}
          </GameRow>
          <h2>All games</h2>
        </div>
      )}

      {shown.length > 0 && <ul className="shop">{shown.map((game) => card(game))}</ul>}

      {!shown.length && !asking && store && (
        <EmptyPage>
          <p>{emptyLine}</p>
          <button type="button" className="button" onClick={clear}>
            Show all games
          </button>
        </EmptyPage>
      )}

      <div ref={end} className="store-end">
        <p role="status">{asking ? (words || tags.length ? 'Searching the stores' : 'Loading games') : online && problem}</p>
        {problem && !asking && online && (
          <button type="button" className="button" onClick={retry}>
            Try again
          </button>
        )}
        {byHand && canLoadMore && !asking && (
          <button type="button" className="button" onClick={loadMore}>
            Look for more
          </button>
        )}
        {shown.length > 0 && !asking && !canLoadMore && <p>Epic only shares its free games, so most of its games can’t be shown here.</p>}
      </div>
    </main>
  );
}
