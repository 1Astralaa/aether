import { useEffect, useMemo, useRef, useState } from 'react';
import { STORE_NAMES, type LibraryGame, type RunningGame, type Shelves, type StoreId } from '../../shared/home';
import { Cover } from '../components/Cover';
import { notHidden } from '../lib/collections';
import { EmptyPage } from '../components/Mascot';
import { cardId, GameCard } from '../components/GameCard';
import { GameRow } from '../components/GameRow';
import { Avatar, People } from '../components/People';
import { dayLabel, timePlayed } from '../lib/game';
import { gameCount } from '../lib/library';
import { ownersOf, type NamedPerson } from '../lib/people';
import { runningLine } from '../lib/running';
import { useSteady } from '../lib/steady';
import { STORE_IDS } from '../lib/store';
import { commonTags, fitting, hasRecord, inOrder, likenesses, NO_FILTERS, PLAYED, reasonFor, shownOn, stillThere, type GameTags, type PlayedFilter, type SuggestFilters } from '../lib/suggest';
import { onlyTimed } from '../lib/timed';
import { TAG_GROUPS, tagsFor } from '../lib/tags';

export interface SuggestView {
  filters: SuggestFilters;
  /** Changes each time the page is opened, so that it doesn't start with the same games. */
  seed: number;
  /** How many times the owner has asked for others. */
  turn: number;
}

interface Props {
  library: LibraryGame[];
  /** Null until they are loaded. */
  tags: GameTags | null;
  shelves: Shelves;
  setFavourite?: (game: LibraryGame, on: boolean) => void;
  /** The accounts to name on games, or none if the owner turned that off. */
  people: NamedPerson[];
  running: RunningGame[];
  now: Date;
  view: SuggestView;
  setView: (view: SuggestView) => void;
  /** The page Back goes to. */
  from: string;
  back: () => void;
  open: (game: LibraryGame, row?: string) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
}

/** Tells its cards apart from the same games on other pages. */
const ROW = 'suggest-';
const TAGS_ID = 'suggest-tags';
/** The tags most of the owner's games have are always there. The rest are behind a button. */
const COMMON = 8;

export function Suggest({ library, tags: loadedTags, shelves, setFavourite, people, running, now, view, setView, from, back, open, play, install }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Coming back from a game's page, its card already has the keyboard.
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);
  const favourite = useSteady((game: LibraryGame, on: boolean) => setFavourite?.(game, on));
  const [allTags, setAllTags] = useState(false);

  const games = useMemo(() => notHidden(library, shelves).filter(({ kind }) => kind === 'game'), [library, shelves]);
  const tags = useMemo(() => loadedTags ?? {}, [loadedTags]);
  const like = useMemo(() => likenesses(games, tags), [games, tags]);
  const common = useMemo(() => commonTags(games, tags), [games, tags]);
  // With one account there is nothing to choose between.
  const accounts = people.length > 1 ? people : [];
  const filters = stillThere(view.filters, shelves, accounts.map(({ id }) => id));

  const fits = (change: Partial<SuggestFilters> = {}) => fitting(games, { ...filters, ...change }, tags, shelves, now);
  const found = fits();
  const [main, ...others] = shownOn(inOrder(found, like, now, view.seed), view.turn);

  const choose = (change: Partial<SuggestFilters>) => setView({ ...view, filters: { ...filters, ...change }, turn: 0 });
  const filtered = filters.played !== 'any' || filters.installed || filters.shelf !== 'all' || [filters.stores, filters.owners, filters.tags].some(({ length }) => length > 0);
  const clear = () => {
    choose(NO_FILTERS);
    // The button that was pressed goes away, so keep the keyboard's place.
    title.current?.focus({ preventScroll: true });
  };

  /** A filter's button, with how many games would fit if it was chosen. One that would leave nothing can't be. */
  const chip = (label: string, chosen: boolean, change: Partial<SuggestFilters>, count = fits(change).length) => (
    <button key={label} type="button" className="chip" aria-pressed={chosen} disabled={!chosen && !count} onClick={() => choose(change)}>
      {label} {!chosen && <span>{count}</span>}
    </button>
  );
  const toggled = <T,>(all: T[], one: T) => (all.includes(one) ? all.filter((other) => other !== one) : [...all, one]);
  /** Choosing another store or account adds its games, so each counts only its own. */
  const storeChip = (id: StoreId) => chip(STORE_NAMES[id], filters.stores.includes(id), { stores: toggled(filters.stores, id) }, fits({ stores: [id] }).length);
  const tagChip = (id: string) => chip(tagsFor([id])[0]?.name ?? id, filters.tags.includes(id), { tags: toggled(filters.tags, id) });

  // Tags that are chosen always show, so that they can be turned off.
  const always = common.slice(0, COMMON);
  const shownTags = [...always, ...filters.tags.filter((id) => !always.includes(id))];

  // What a filter can't know about is said, so that a missing game isn't a mystery.
  const unknown = [
    filters.played !== 'any' && [games.filter((game) => !hasRecord(game)).length, 'no record of how long you’ve played'] as const,
    filters.tags.length > 0 && [games.filter(({ id }) => !tags[id]).length, 'no tags on this PC yet'] as const,
  ].flatMap((one) => (one && one[0] ? [`${gameCount(one[0])} left out, because there ${one[0] === 1 ? 'is' : 'are'} ${one[1]}.`] : []));

  const stores = [...STORE_IDS, 'own' as const].filter((id) => games.some((game) => game.stores.includes(id)));
  const mainRunning = running.find(({ id }) => id === main?.id);
  const action = mainRunning ? 'Playing' : main?.installed ? 'Play' : 'Install';

  return (
    <main className="wide suggest">
      <div className="page-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            What to play
          </h1>
          <p>Choose what you feel like, and Aether suggests games you already have.</p>
        </div>
        <button type="button" className="button" onClick={back}>
          Back to {from}
        </button>
      </div>

      {games.length > 0 && (
        <div className="suggest-filters">
          <div className="library-filters">
            <div role="group" aria-label="How much you’ve played">
              {(Object.keys(PLAYED) as (keyof typeof PLAYED)[]).map((id) => chip(PLAYED[id], filters.played === id, { played: (filters.played === id ? 'any' : id) satisfies PlayedFilter }))}
            </div>
            {games.some(({ installed }) => !installed) && <div>{chip('Installed', filters.installed, { installed: !filters.installed })}</div>}
            {stores.length > 1 && (
              <div role="group" aria-label="Stores">
                {stores.map(storeChip)}
              </div>
            )}
            {accounts.length > 0 && (
              <div role="group" aria-label="Accounts">
                {accounts.map(({ id, picture, label }) => (
                  <button key={id} type="button" className="chip chip-person" aria-pressed={filters.owners.includes(id)} onClick={() => choose({ owners: toggled(filters.owners, id) })}>
                    <Avatar picture={picture} label={label} />
                    <span className="person-name">{label}</span> <span>{fits({ owners: [id] }).length}</span>
                  </button>
                ))}
              </div>
            )}
            {(shelves.favourites.length > 0 || shelves.collections.length > 0) && (
              <div>
                <select aria-label="Choose from" value={filters.shelf} onChange={({ target: { value } }) => choose({ shelf: value === 'all' || value === 'favourites' ? value : Number(value) })}>
                  <option value="all">From all games</option>
                  <option value="favourites">From Favourites</option>
                  {shelves.collections.map(({ id, name }) => (
                    <option key={id} value={id}>
                      From {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {common.length > 0 && (
            <div className="library-filters">
              <div role="group" aria-label="Tags">
                {shownTags.map(tagChip)}
                {common.length > COMMON && (
                  <button type="button" className="chip chip-opens" aria-expanded={allTags} aria-controls={TAGS_ID} onClick={() => setAllTags(!allTags)}>
                    More tags
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M2 4.5 6 8.5 10 4.5" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          )}
          <div id={TAGS_ID} className="tag-panel" hidden={!allTags}>
            {allTags &&
              TAG_GROUPS.map((group) => ({ name: group.name, ids: group.tags.map(({ id }) => id).filter((id) => common.includes(id) && !shownTags.includes(id)) }))
                .filter(({ ids }) => ids.length)
                .map(({ name, ids }) => (
                  <div key={name} role="group" aria-label={name}>
                    <h2>{name}</h2>
                    <div>{ids.map(tagChip)}</div>
                  </div>
                ))}
          </div>
          <p className="suggest-count">
            <span role="status">{gameCount(found.length)} {found.length === 1 ? 'fits' : 'fit'}.</span> {unknown.join(' ')}{' '}
            {filtered && (
              <button type="button" className="link" onClick={clear}>
                Clear filters
              </button>
            )}
          </p>
        </div>
      )}

      {/* Until the tags are here the order isn't final, so nothing shows that would then jump. */}
      {loadedTags && main && (
        <>
          <section className="last-played" aria-label="Suggested game">
            <button type="button" className="card-open" id={cardId(main.id, ROW)} aria-label={`About ${main.name}`} onClick={() => open(main, ROW)}>
              <Cover src={main.hero ?? main.cover} name={main.name} />
            </button>
            <div className="last-text">
              <div role="status">
                <h2>{main.name}</h2>
                <p>{reasonFor(main, like.get(main.id), shelves.favourites.includes(main.id), now)}</p>
              </div>
              {mainRunning && <p className="running">{runningLine(mainRunning, main.kind, now)}</p>}
              <dl>
                <div>
                  <dt>{onlyTimed(main) ? 'Timed by Aether' : 'Time played'}</dt>
                  <dd className="stat-value">{main.minutesPlayed === null ? 'Not recorded' : main.minutesPlayed ? timePlayed(main.minutesPlayed) : 'None'}</dd>
                </div>
                {main.lastPlayed && (
                  <div>
                    <dt>Last played</dt>
                    <dd className="stat-value">{dayLabel(main.lastPlayed, now)}</dd>
                  </div>
                )}
              </dl>
              {ownersOf(main, people).length > 0 && <People people={ownersOf(main, people)} />}
              <div className="suggest-buttons">
                <button type="button" className="play-large" aria-label={`${action} ${main.name}`} aria-disabled={mainRunning !== undefined} onClick={mainRunning ? undefined : () => (main.installed ? play(main) : install(main))}>
                  {action}
                </button>
                {others.length > 0 && (
                  <button type="button" className="button" onClick={() => setView({ ...view, filters, turn: view.turn + 1 })}>
                    Suggest others
                  </button>
                )}
              </div>
            </div>
          </section>
          {others.length > 0 && (
            <GameRow title="Or one of these" empty="">
              {others.map((game) => (
                <GameCard key={game.id} game={game} row={ROW} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading="h3" favourite={shelves.favourites.includes(game.id)} setFavourite={setFavourite && favourite} open={open} play={play} install={install} />
              ))}
            </GameRow>
          )}
        </>
      )}
      {!games.length && <EmptyPage><p>There are no games in your library yet. Once Aether finds some, it can suggest one.</p></EmptyPage>}
      {games.length > 0 && !found.length && <EmptyPage><p>None of your games fit all of that. Turn a filter off to see more.</p></EmptyPage>}
    </main>
  );
}
