import { useEffect, useRef, useState } from 'react';
import { STORE_NAMES, type LibraryGame, type LibraryScan, type Profile as ProfileData, type ProfileAchievement, type ProfileAchievements, type RunningGame, type Shelves, type StoreAccount } from '../../shared/home';
import { Picture } from '../components/Achievements';
import { EditProfile } from '../components/EditProfile';
import { cardId, GameCard } from '../components/GameCard';
import { GameRow } from '../components/GameRow';
import { Avatar } from '../components/People';
import { Progress } from '../components/Progress';
import { count, dayLabel, percentUnlocked, rarityLine, timePlayed } from '../lib/game';
import { favouritesRow, mostPlayedRow } from '../lib/home';
import { gameCount } from '../lib/library';
import { personName, type NamedPerson } from '../lib/people';
import { monthOf, pictureOf, platforms, totals } from '../lib/profile';
import { useSteady } from '../lib/steady';

interface Props {
  profile: ProfileData;
  /** Null until they have been added up. */
  achievements: ProfileAchievements | null;
  scan: LibraryScan;
  accounts: StoreAccount[];
  people: NamedPerson[];
  running: RunningGame[];
  shelves: Shelves;
  now: Date;
  rename: (name: string) => Promise<boolean>;
  choosePicture: (picture: string | null) => void;
  addPicture: (file: File) => Promise<void>;
  setFavourite?: (game: LibraryGame, on: boolean) => void;
  goToSettings: () => void;
  open: (game: LibraryGame, row?: string) => void;
  play: (game: LibraryGame) => void;
  install: (game: LibraryGame) => void;
}

/** The owner's own page: who they are here, what they have and what they've done. Nobody else can see it. */
export function Profile({ profile, achievements, scan, accounts, people, running, shelves, now, rename, choosePicture, addPicture, setFavourite, goToSettings, open, play, install }: Props) {
  const [editing, setEditing] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Going back from a game puts the keyboard on that game instead.
  useEffect(() => {
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);
  const favourite = useSteady((game: LibraryGame, on: boolean) => setFavourite?.(game, on));

  const { games, installed, minutes } = totals(scan.games);
  const finished = (achievements?.finished ?? []).flatMap((id) => scan.games.find((game) => game.id === id) ?? []);
  const favourites = favouritesRow(scan.games, shelves.favourites);

  const close = () => {
    setEditing(false);
    edit.current?.focus();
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

  return (
    <main className="wide profile">
      <div className="profile-head">
        <img className="profile-picture" src={pictureOf(profile)} alt="" draggable={false} />
        <div>
          <h1 ref={title} tabIndex={-1}>
            {profile.name ?? 'Your profile'}
          </h1>
          {achievements?.first && <p>Unlocking achievements since {monthOf(achievements.first)}</p>}
          <p>Only on this PC. Nobody else can see it.</p>
        </div>
        <button type="button" ref={edit} className="button" aria-expanded={editing} aria-controls="edit-profile" onClick={() => setEditing(!editing)}>
          {editing ? 'Close' : 'Edit profile'}
        </button>
      </div>
      {editing && <EditProfile profile={profile} rename={rename} choose={choosePicture} add={addPicture} close={close} />}

      <dl className="stats">
        <Stat label="Time played" value={minutes === null ? 'Not recorded' : timePlayed(minutes)} note={minutes === null ? 'Connect Steam to see it' : 'In total, as your stores recorded it'} />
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

      <section className="game-section" aria-labelledby="platforms">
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
        <p className="library-note">Only Steam can be connected so far. For the others, Aether counts the games installed on this PC.</p>
      </section>

      <div className="profile-rows">
        {favourites.length > 0 && (
          <GameRow title="Favourites" empty="">
            {cards(favourites, 'profile-favourites-')}
          </GameRow>
        )}
        <GameRow title="Most played" empty="No playtime recorded yet. Games appear here once their store has counted some.">
          {cards(mostPlayedRow(scan.games), 'profile-most-')}
        </GameRow>
        {finished.length > 0 && (
          <GameRow title="Every achievement unlocked" note={gameCount(finished.length)} empty="">
            {cards(finished.slice(0, 10), 'profile-finished-')}
          </GameRow>
        )}
      </div>

      {achievements && (
        <section className="game-section" aria-labelledby="profile-achievements">
          <h2 id="profile-achievements">Achievements</h2>
          <p>{achievements.unlocked ? 'From games whose achievements Steam has saved on this PC.' : 'None unlocked yet. They appear here once Steam has saved some on this PC.'}</p>
          {list('Latest', 'profile-latest-', achievements.latest)}
          {list('Rarest', 'profile-rarest-', achievements.rarest)}
        </section>
      )}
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
