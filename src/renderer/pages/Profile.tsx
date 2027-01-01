import { useEffect, useRef, useState, type ReactNode } from 'react';
import { STORE_NAMES, type Badges, type GameDetails, type LibraryGame, type PlayDays, type PlayYear, type LibraryScan, type Profile as ProfileData, type ProfileAchievement, type ProfileAchievements, type RunningGame, type Shelves, type StoreAccount, type Week } from '../../shared/home';
import { DEFAULT_LAYOUT, type ProfileLayout, type ProfileRowId } from '../../shared/layout';
import { Picture } from '../components/Achievements';
import { BadgeCase } from '../components/BadgeCase';
import { CustomiseButton, CustomisePanel } from '../components/Customise';
import { DayColumns } from '../components/DayColumns';
import { EditProfile } from '../components/EditProfile';
import { cardId, GameCard } from '../components/GameCard';
import { GameRow } from '../components/GameRow';
import { OrderedRow } from '../components/OrderedRow';
import { Avatar } from '../components/People';
import { PlayingBar, type OpenNow } from '../components/PlayingBar';
import { PlayCalendar } from '../components/PlayCalendar';
import { Progress } from '../components/Progress';
import { RowChoices } from '../components/RowChoices';
import { Status } from '../components/Status';
import { count, dayLabel, percentUnlocked, rarityLine, timePlayed } from '../lib/game';
import { notHidden } from '../lib/collections';
import { favouritesRow, mostPlayedRow, pinnedRow } from '../lib/home';
import { PROFILE_ROW_NAMES } from '../lib/layout';
import { gameCount } from '../lib/library';
import { personName, type NamedPerson } from '../lib/people';
import { RoomDoor } from '../components/RoomDoor';
import { monthOf, pictureOf, platforms, totals, totalsNote, weekGames, weekNote } from '../lib/profile';
import { useSteady } from '../lib/steady';

interface Props {
  profile: ProfileData;
  /** Null until they have been added up. */
  achievements: ProfileAchievements | null;
  /** Null until it has been added up, and in the older version. */
  week: Week | null;
  /** The same, for each day of the last year. */
  year: PlayYear | null;
  /** Null until they have been looked at, and in the older version. */
  badges: Badges | null;
  layout: ProfileLayout;
  /** Missing in the older version, where pages can't be changed. */
  setLayout?: (layout: ProfileLayout) => void;
  scan: LibraryScan;
  accounts: StoreAccount[];
  people: NamedPerson[];
  running: RunningGame[];
  /** What is open now, with any games before the apps. */
  openNow: OpenNow[];
  load: (gameId: string, account: string | null) => Promise<GameDetails>;
  loadDays?: (gameId: string) => Promise<PlayDays>;
  shelves: Shelves;
  now: Date;
  rename: (name: string) => Promise<boolean>;
  /** Missing in the older version. */
  setStatus?: (status: string) => Promise<boolean>;
  choosePicture: (picture: string | null) => void;
  addPicture: (file: File) => Promise<void>;
  setFavourite?: (game: LibraryGame, on: boolean) => void;
  /** Changes their top 10. Missing in the older version. */
  placeTop?: (game: LibraryGame, at: number | null) => Promise<boolean>;
  goToSettings: () => void;
  /** Missing in the older version. */
  /** How much Nimbus has to spend. */
  stardust?: number;
  openRoom?: () => void;
  open: (game: LibraryGame, row?: string) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
}

const EDIT_ID = 'edit-profile';
const PANEL_ID = 'customise-profile';

/** The owner's own page: who they are here, what they have and what they've done. Nobody else can see it. */
export function Profile({ profile, achievements, week, year, badges, layout, setLayout, scan, accounts, people, running, openNow, load, loadDays, shelves, now, rename, setStatus, choosePicture, addPicture, setFavourite, placeTop, goToSettings, stardust, openRoom, open, play, install }: Props) {
  /** Only one is open at a time. */
  const [panel, setPanel] = useState<'edit' | 'customise' | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Going back from a game puts the keyboard on that game instead.
  useEffect(() => {
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);
  const favourite = useSteady((game: LibraryGame, on: boolean) => setFavourite?.(game, on));

  const { games, installed, minutes, timed } = totals(scan.games);
  // Totals and achievements are a record of what was played, so they count hidden games too. The rows leave them out.
  const inRows = notHidden(scan.games, shelves);
  const finished = (achievements?.finished ?? []).flatMap((id) => scan.games.find((game) => game.id === id) ?? []);
  const top = pinnedRow(inRows, shelves.top);
  const [ordering, setOrdering] = useState(false);
  const shown = layout.rows.filter(({ show }) => show);

  const playing = openNow[0]?.game.kind === 'game';

  /** Puts the keyboard back on the button that opened it. */
  const close = (id: string) => {
    setPanel(null);
    document.querySelector<HTMLElement>(`[aria-controls="${id}"]`)?.focus();
  };

  const cards = (list: LibraryGame[], row: string) =>
    list.map((game) => (
      <GameCard key={game.id} game={game} row={row} now={now} people={people} running={running.find(({ id }) => id === game.id)} heading="h3" favourite={shelves.favourites.includes(game.id)} setFavourite={setFavourite && favourite} open={open} play={play} install={install} />
    ));

  const list = (heading: string, row: string, all: ProfileAchievement[]) =>
    all.length > 0 && (
      <section className="achievement-group" aria-labelledby={`${row}title`}>
        <h3 id={`${row}title`}>{heading}</h3>
        <ul className="achievements">
          {all.map((one) => {
            const game = scan.games.find(({ id }) => id === one.gameId);
            const from = `${row}${one.id}-`;
            return (
              <li key={`${one.gameId} ${one.id}`} className="achievement">
                <Picture src={one.picture} unlocked />
                <div className="achievement-text">
                  <h4 className="card-name">{one.name}</h4>
                  <p className="card-quiet">{one.description}</p>
                  {game && (
                    <button type="button" className="link" id={cardId(game.id, from)} onClick={() => open(game, from)}>
                      {one.game}
                    </button>
                  )}
                </div>
                <p className="achievement-side">
                  <span>{one.unlockedAt ? dayLabel(one.unlockedAt, now) : 'Unlocked'}</span>
                  {one.rarity !== null && <span className="card-quiet">{rarityLine(one.rarity)}</span>}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
    );

  const rows: Record<ProfileRowId, () => ReactNode> = {
    totals: () => (
      <dl key="totals" className="stats">
        <Stat label="Time played" value={minutes === null ? 'Not recorded' : timePlayed(minutes)} note={totalsNote(minutes, timed)} />
        <Stat label="Games" value={count(games)} note={`${count(installed)} installed`} />
        <div>
          <dt>Achievements</dt>
          <dd>
            <span className="stat-value">{achievements ? (achievements.total ? `${count(achievements.unlocked)} of ${count(achievements.total)}` : 'None yet') : 'Adding up…'}</span>
            {achievements && achievements.total > 0 && (
              <span className="stat-note">
                Across {gameCount(achievements.games)}
                <Progress label="Achievements unlocked" value={percentUnlocked(achievements.unlocked, achievements.total)} />
              </span>
            )}
          </dd>
        </div>
        <Stat label="Completed games" value={achievements ? count(finished.length) : 'Adding up…'} note="With every achievement unlocked" />
      </dl>
    ),
    top: () => (
      <OrderedRow key="top" title={PROFILE_ROW_NAMES.top} called="your top 10" data-show="top" all={shelves.top} games={top} library={inRows.filter(({ kind }) => kind === 'game')} place={placeTop} editing={ordering} setEditing={setOrdering} empty="Nothing here yet. Choose your favourite games of all time and put them in order.">
        {cards(top, 'profile-top-')}
      </OrderedRow>
    ),
    week: () => week && <WeekPlayed key="week" week={week} />,
    year: () => year && <PlayCalendar key="year" year={year} />,
    badges: () => badges && <BadgeCase key="badges" badges={badges} now={now} />,
    platforms: () => (
      <section key="platforms" className="game-section" aria-labelledby="platforms">
        <h2 id="platforms">Platforms</h2>
        <ul className="platforms">
          {platforms(accounts, scan).map(({ store, state, games, note }) => {
            const connected = accounts.find((account) => account.store === store)?.accounts ?? [];
            return (
              <li key={store}>
                <div className="platform-head">
                  <h3>{STORE_NAMES[store]}</h3>
                  {state === 'connected' && <span className="card-badge">Connected</span>}
                </div>
                <p className="stat-value">{games}</p>
                <p className="card-quiet">{note}</p>
                {connected.length > 0 && (
                  <ul className="people" aria-label={`${STORE_NAMES[store]} accounts`}>
                    {connected.map((person) => (
                      <li key={person.id}>
                        <Avatar picture={person.picture} label={personName(person, store)} />
                        <span className="person-name">{personName(person, store)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {(state === 'ready' || state === 'hidden') && (
                  <button type="button" className="button" aria-label={`Connect ${STORE_NAMES[store]} in Settings`} onClick={goToSettings}>
                    Connect
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="library-note">Only Steam can be connected so far. Epic’s games come from the list its launcher keeps on this PC. For the others, Aether counts the games installed here.</p>
      </section>
    ),
    favourites: () => (
      <GameRow key="favourites" title={PROFILE_ROW_NAMES.favourites} empty="No favourites yet. Press the star on any game to add it.">
        {cards(favouritesRow(inRows, shelves.favourites), 'profile-favourites-')}
      </GameRow>
    ),
    most: () => (
      <GameRow key="most" title={PROFILE_ROW_NAMES.most} empty="No playtime recorded yet. Games appear here once you’ve played them.">
        {cards(mostPlayedRow(inRows), 'profile-most-')}
      </GameRow>
    ),
    finished: () => (
      <GameRow key="finished" title={PROFILE_ROW_NAMES.finished} note={finished.length ? gameCount(finished.length) : undefined} empty={achievements ? 'None yet. A game appears here once you’ve unlocked everything in it.' : 'Adding up…'}>
        {cards(notHidden(finished, shelves).slice(0, 10), 'profile-finished-')}
      </GameRow>
    ),
    achievements: () =>
      achievements && (
        <section key="achievements" className="game-section" aria-labelledby="profile-achievements">
          <h2 id="profile-achievements">Achievements</h2>
          <p>{achievements.unlocked ? 'From games whose achievements Steam has saved on this PC.' : 'None unlocked yet. They appear here once Steam has saved some on this PC.'}</p>
          {list('Latest', 'profile-latest-', achievements.latest)}
          {list('Rarest', 'profile-rarest-', achievements.rarest)}
        </section>
      ),
  };

  return (
    <main className="wide profile">
      <div className="profile-head">
        <img className="profile-picture" data-playing={playing} src={pictureOf(profile)} alt="" draggable={false} />
        <div>
          <h1 ref={title} tabIndex={-1}>
            {profile.name ?? 'Your profile'}
          </h1>
          {setStatus && <Status status={profile.status} save={setStatus} />}
          {achievements?.first && <p>Unlocking achievements since {monthOf(achievements.first)}</p>}
          <p>Only on this PC. Nobody else can see it.</p>
        </div>
        <div className="home-buttons">
          <button type="button" className="chip" aria-expanded={panel === 'edit'} aria-controls={EDIT_ID} onClick={() => setPanel(panel === 'edit' ? null : 'edit')}>
            {panel === 'edit' ? 'Close' : 'Edit profile'}
          </button>
          {setLayout && <CustomiseButton open={panel === 'customise'} panel={PANEL_ID} toggle={() => setPanel(panel === 'customise' ? null : 'customise')} />}
        </div>
      </div>
      {panel === 'edit' && <EditProfile profile={profile} rename={rename} choose={choosePicture} add={addPicture} close={() => close(EDIT_ID)} />}

      {openRoom && <RoomDoor trophies={achievements && achievements.trophies.filter((id) => inRows.some((game) => game.id === id)).length} stardust={stardust} open={openRoom} />}

      {openNow.length > 0 && (
        <section className="open-now" aria-labelledby="open-now">
          <h2 id="open-now">{playing ? 'Playing now' : 'Open now'}</h2>
          {openNow.map((one) => (
            <PlayingBar key={one.game.id} {...one} place="card" id={cardId(one.game.id, 'profile-now-')} now={now} load={load} loadDays={loadDays} open={() => open(one.game, 'profile-now-')} />
          ))}
        </section>
      )}

      <div className="home-body" data-customising={panel === 'customise'}>
        {setLayout && (
          <CustomisePanel id={PANEL_ID} open={panel === 'customise'} page="Profile" note="Choose what your profile shows and in what order. Changes are saved as you make them." reset={() => setLayout(DEFAULT_LAYOUT.profile)} close={() => close(PANEL_ID)}>
            <RowChoices page={layout} names={PROFILE_ROW_NAMES} change={setLayout} />
          </CustomisePanel>
        )}
        <div className="home-rows profile-rows">
          {shown.map(({ row }) => rows[row]())}
          {!shown.length && <p className="row-empty">Your profile has no sections. Press Customise to choose some.</p>}
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <span className="stat-value">{value}</span>
        <span className="stat-note">{note}</span>
      </dd>
    </div>
  );
}

function WeekPlayed({ week }: { week: Week }) {
  return (
    <section className="game-section" aria-labelledby="profile-week">
      <h2 id="profile-week">{PROFILE_ROW_NAMES.week}</h2>
      <p>{weekNote(week)}</p>
      <div className="week">
        <div>
          <p className="stat-value">{timePlayed(week.minutes)}</p>
          <p className="stat-note">{weekGames(week)}</p>
        </div>
        <DayColumns days={week.days} />
      </div>
    </section>
  );
}
