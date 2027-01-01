import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { STORE_NAMES, type Drive, type GameDetails, type LibraryGame, type PlayDays, type Review, type RunningGame, type Shelves, type StoreId } from '../../shared/home';
import { Achievements } from '../components/Achievements';
import { CollectionMark } from '../components/CollectionMark';
import { Cover } from '../components/Cover';
import { DayColumns } from '../components/DayColumns';
import { TimesOfDay } from '../components/TimesOfDay';
import { JoinGame } from '../components/JoinGame';
import { Makers } from '../components/Makers';
import { Avatar, People, WhoseProgress } from '../components/People';
import { NeedsUpdate } from '../components/NeedsUpdate';
import { NewCollection } from '../components/NewCollection';
import { PlayHistory } from '../components/PlayHistory';
import { Progress } from '../components/Progress';
import { Star } from '../components/Star';
import { Tags } from '../components/Tags';
import { YourReview, type ReviewEdit } from '../components/YourReview';
import { clockTime, count, dayLabel, nameList, percentUnlocked, timePlayed } from '../lib/game';
import { installSizeLine, roomLine, sizeLine } from '../lib/library';
import { copyName, fileName } from '../lib/own';
import { everyoneLabel, ownersOf, playedAs, playingAs, progressOf, switchLine, type NamedPerson } from '../lib/people';
import { runningLine } from '../lib/running';
import { daysNote, onlyTimed, totalNote, upToDate } from '../lib/timed';
import { updateNote, UpdatesNow } from '../lib/updates';
import { hasGuides } from '../lib/guides';
import { COMPARE_ID } from './pages';
import type { OwnActions, ShelfActions } from './Library';

interface Props {
  game: LibraryGame;
  now: Date;
  /** Every connected account. */
  people: NamedPerson[];
  /** False if the owner turned off naming accounts on games. Choosing whose progress to see stays, because it needs the names. */
  nameOwners: boolean;
  /** Missing if it isn't open. */
  running?: RunningGame;
  shelves: Shelves;
  /** Missing in the older version, which has no favourites or collections. */
  change?: ShelfActions;
  /** The owner's own. Missing until they are loaded, so that one Aether couldn't read is never written over. */
  yours?: { review?: Review; save: (change: ReviewEdit) => Promise<boolean>; remove: (review: Review) => void };
  /** Cards it could be joined with, because they may be the same game. */
  others: LibraryGame[];
  /** Missing in the older version. Each gives false if it didn't work. */
  join?: (other: LibraryGame) => Promise<boolean>;
  separate?: () => Promise<boolean>;
  /** Changes when Aether has looked again, so this page does too. */
  scannedAt: string;
  load: (gameId: string, account: string | null) => Promise<GameDetails>;
  /** Missing in the older version, which doesn't time games. */
  loadDays?: (gameId: string) => Promise<PlayDays>;
  /** Missing in the older version. */
  loadDrives?: () => Promise<Drive[]>;
  /** The account whose progress was last asked for, on any game. Null for every account together, undefined to follow the store. */
  whose: string | null | undefined;
  setWhose: (account: string | null) => void;
  back: () => void;
  /** `store` is null for whichever copy comes first. */
  play: (store: StoreId | null) => void;
  install: () => void;
  /** Asks first. Missing in the older version. */
  uninstall?: () => void;
  /** Opens the page that compares two games. Missing in the older version. */
  compare?: () => void;
  /** Shows games with this tag in the Store. */
  showTag: (tag: string) => void;
  /** Shows a developer or publisher. Missing in the older version. */
  showMaker?: (name: string) => void;
  /** Guides other players have written, and the game's discussions in the browser. Missing in the older version. */
  community?: { guides: () => void; discussions: () => void };
  /** Changing or removing a file the owner added. Missing in the older version. */
  own?: OwnActions;
}

/** The button that opens the guides, to come back to. */
export const GUIDES_ID = 'open-guides';
const JOIN_ID = 'join-game';

const FAILED: GameDetails = { about: null, developers: [], achievements: null, problem: 'Aether couldn’t load the rest of this page. Go back, then open it again.' };

export function Game({ game: found, now, people, nameOwners, running, shelves, change, yours, others, join, separate, scannedAt, load, loadDays, loadDrives, whose, setWhose, back, play, install, uninstall, compare, showTag, showMaker, community, own }: Props) {
  const owners = ownersOf(found, people);
  const account = progressOf(owners, whose);
  const [playDays, setPlayDays] = useState<{ id: string; days: PlayDays } | null>(null);
  const days = playDays?.id === found.id ? playDays.days : null;
  const game = playedAs(upToDate(found, days), account);
  const isApp = game.kind === 'app';
  const [joining, setJoining] = useState(false);
  const pinned = shelves.pinned.includes(game.id);
  const next = shelves.next.includes(game.id);
  const hidden = shelves.hidden.includes(game.id);
  const smart = shelves.collections.filter(({ rules, games }) => rules && games.includes(game.id)).map(({ name }) => name);
  /** Without the owner's own file, unless that is all there is. */
  const fromStores = game.stores.filter((id) => id !== 'own');
  const onlyOwn = !fromStores.length;
  const names = fromStores.map((id) => STORE_NAMES[id]);
  const stores = nameList(names);
  const title = useRef<HTMLHeadingElement>(null);
  // Tells a screen reader that the page changed, and starts keyboard use from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), [game.id]);

  const [details, setDetails] = useState<GameDetails | null>(null);
  useEffect(() => {
    let current = true;
    const show = (found: GameDetails) => current && setDetails(found);
    load(game.id, account).then(show, () => show(FAILED));
    return () => {
      current = false;
    };
  }, [game.id, scannedAt, load, account]);

  // Asked for each minute while it's open, because the time goes up.
  const minute = running ? now : null;
  useEffect(() => {
    // Aether doesn't time apps.
    if (isApp || !loadDays) return;
    let current = true;
    // Without them, the rest of the page still works.
    loadDays(game.id).then((days) => current && setPlayDays({ id: game.id, days }), () => {});
    return () => {
      current = false;
    };
  }, [game.id, isApp, scannedAt, loadDays, minute]);

  const [drives, setDrives] = useState<Drive[]>([]);
  const canInstall = !game.installed && !onlyOwn;
  useEffect(() => {
    if (!canInstall || !loadDrives) return;
    let current = true;
    // Without them, the rest of the page still works.
    const look = () => void loadDrives().then((drives) => current && setDrives(drives), () => {});
    look();
    // Something may have been deleted to make room.
    window.addEventListener('focus', look);
    return () => {
      current = false;
      window.removeEventListener('focus', look);
    };
  }, [canInstall, scannedAt, loadDrives]);
  const room = canInstall ? roomLine(details?.installSize, drives) : null;

  const closeJoining = () => {
    setJoining(false);
    title.current?.focus({ preventScroll: true });
  };

  const playing = nameOwners ? playingAs(game, people) : null;
  // An app can be opened again to bring it back, but a game that is running has nothing to start.
  const started = running !== undefined && !isApp;
  const update = useContext(UpdatesNow).get(game.id);
  const toSwitch = started ? null : switchLine(game, people);
  const chosen = owners.find(({ id }) => id === account);
  // The achievements take a moment to change, so this names whoever is showing.
  const showing = owners.find(({ id }) => id === details?.achievementsOf);
  const player = owners.length < 2 ? undefined : showing ? `by ${showing.label}` : `across ${everyoneLabel(owners).toLowerCase()}`;
  const achievements = details?.achievements ?? [];
  const unlocked = achievements.filter((one) => one.unlocked).length;

  return (
    <main className="wide">
      <div className="game-top">
        <button type="button" className="button" onClick={back}>
          Back
        </button>
        {change && (
          <div>
            {hidden && <p>Hidden from your library</p>}
            {join && others.length > 0 && (
              <button type="button" className="button" aria-expanded={joining} aria-controls={JOIN_ID} onClick={() => setJoining(!joining)}>
                Join duplicate
              </button>
            )}
            {separate && game.joined && (
              <button type="button" className="button" onClick={() => void separate()}>
                Separate cards
              </button>
            )}
            {own && game.own && (
              <>
                <button type="button" className="button" onClick={() => own.edit(game)}>
                  Edit
                </button>
                <button type="button" className="button" onClick={() => own.remove(game)}>
                  Remove from Aether
                </button>
              </>
            )}
            {compare && !isApp && (
              <button type="button" id={COMPARE_ID} className="button" onClick={compare}>
                Compare
              </button>
            )}
            {uninstall && !started && game.uninstallFrom && game.uninstallFrom.length > 0 && (
              <button type="button" className="button" data-show="uninstall" onClick={uninstall}>
                Uninstall
              </button>
            )}
            {!hidden && (
              <button type="button" className="button" onClick={() => void change.setPinned(game, !pinned)}>
                {pinned ? 'Unpin from Home' : 'Pin to Home'}
              </button>
            )}
            {!hidden && !isApp && (
              <button type="button" className="button" onClick={() => void change.setNext(game, !next)}>
                {next ? 'Remove from Play next' : 'Add to Play next'}
              </button>
            )}
            <button type="button" className="button" onClick={() => void change.setHidden([game], !hidden, true)}>
              {hidden ? 'Show again' : `Hide this ${game.kind}`}
            </button>
          </div>
        )}
      </div>
      {join && joining && <JoinGame key={game.id} id={JOIN_ID} game={game} others={others} join={join} close={closeJoining} />}
      <div className="hero">
        <Cover src={game.hero ?? game.cover} name={game.name} />
      </div>
      <div className="game-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            {game.name}
          </h1>
          {details && <Makers developers={details.developers} publishers={details.publishers ?? []} show={isApp ? undefined : showMaker} />}
          {nameOwners && owners.length === 1 && <People people={owners} />}
        </div>
        <div className="play-side">
          <div className="play-buttons">
            {change && <Star large name={game.name} on={shelves.favourites.includes(game.id)} set={(on) => void change.setFavourite(game, on)} />}
            <button type="button" className="play-large" aria-describedby={[playing && 'playing-as', room && 'room', update && !running && 'update-note'].filter(Boolean).join(' ') || undefined} aria-disabled={started} onClick={started ? undefined : () => (game.installed ? play(null) : install())}>
              {started ? 'Playing' : !game.installed ? 'Install' : isApp ? 'Open' : 'Play'}
            </button>
          </div>
          {room && (
            <div id="room" className="room-left">
              {room.warning && <p>{room.warning}</p>}
              <p>{room.free}</p>
            </div>
          )}
          {running ? <p className="running">{runningLine(running, game.kind, now)}</p> : <NeedsUpdate game={game} />}
          {playing && (
            <p id="playing-as" className="playing-as">
              <Avatar picture={playing.picture} label={playing.label} />
              <span className="person-name">
                {isApp ? 'Opening' : 'Playing'} as {playing.label}
              </span>
            </p>
          )}
        </div>
      </div>
      {game.own?.missing && (
        <p className="switch-account">Aether can’t find {fileName(game.own.file)}. It may have moved, or its drive may not be connected. Press Edit to choose where it is now.</p>
      )}
      {update && !running && (
        <p id="update-note" className="switch-account">
          {updateNote(update, game)}
        </p>
      )}
      {toSwitch && <p className="switch-account">{toSwitch}</p>}
      {!isApp && details?.tags && details.tags.length > 0 && <Tags tags={details.tags} show={showTag} />}

      {change && (
        <section className="in-collections" aria-labelledby="in-collections">
          <h2 id="in-collections">Collections</h2>
          <div>
            {shelves.collections.filter(({ rules }) => !rules).map((one) => {
              const { id, name, games } = one;
              const added = games.includes(game.id);
              return (
                <button key={id} type="button" className="chip" aria-pressed={added} onClick={() => void change.put(id, game, !added)}>
                  <CollectionMark collection={one} />
                  {name}
                </button>
              );
            })}
            <NewCollection create={async (name) => (await change.create(name, game)) !== null} />
          </div>
          {smart.length > 0 && <p>It’s also in {nameList(smart)}, because it fits the rules.</p>}
        </section>
      )}

      {owners.length > 1 && <WhoseProgress owners={owners} chosen={account} choose={setWhose} />}
      <dl className="stats">
        <Stat label={isApp ? 'Time used' : 'Time played'} value={game.minutesPlayed === null ? 'Not recorded' : timePlayed(game.minutesPlayed)} note={chosen && game.minutesPlayed !== null ? `By ${chosen.label} on ${STORE_NAMES[chosen.store]}` : totalNote(game, owners.map(({ label }) => label), days?.since ?? null, now)} />
        {game.minutesTwoWeeks !== null && !onlyTimed(game) && (
          <Stat label="Last 14 days" value={game.minutesTwoWeeks ? timePlayed(game.minutesTwoWeeks) : 'None'} note={game.minutesTwoWeeks ? `From ${chosen ? STORE_NAMES[chosen.store] : stores}` : null} />
        )}
        <Stat label={isApp ? 'Last opened' : 'Last played'} value={game.lastPlayed ? dayLabel(game.lastPlayed, now) : game.minutesPlayed === 0 ? 'Not yet' : 'Not recorded'} note={game.lastPlayed && `At ${clockTime(game.lastPlayed)}`} />
        {achievements.length > 0 && (
          <Stat label="Achievements" value={`${count(unlocked)} of ${count(achievements.length)}`} note={<Progress label="Achievements unlocked" value={percentUnlocked(unlocked, achievements.length)} />} />
        )}
      </dl>

      {yours && !isApp && <YourReview key={`review ${game.id}`} game={game} now={now} {...yours} />}

      {community && hasGuides(game) && (
        <section className="game-section" aria-labelledby="community">
          <h2 id="community">From the community</h2>
          <p>Guides that other players have written on Steam, to read here. Discussions open in your browser.</p>
          <div className="community">
            <button type="button" id={GUIDES_ID} className="button" onClick={community.guides}>
              Guides
            </button>
            <button type="button" className="button" onClick={community.discussions}>
              Discussions on Steam
            </button>
          </div>
        </section>
      )}

      {days && (
        <section className="game-section" aria-labelledby="play-days">
          <h2 id="play-days">Day by day</h2>
          <p>{daysNote(days, game, owners.length > 1, now)}</p>
          <div className="week">
            <div>
              <p className="stat-value">{days.minutes ? timePlayed(days.minutes) : 'Nothing timed'}</p>
              <p className="stat-note">In the last 14 days</p>
            </div>
            {days.minutes > 0 && <DayColumns days={days.days} />}
          </div>
        </section>
      )}

      {days && <TimesOfDay days={days} />}

      {days && days.history.length > 0 && <PlayHistory key={`plays ${game.id}`} plays={days.history} open={running !== undefined} now={now} />}

      {achievements.length > 0 && <Achievements key={game.id} achievements={achievements} store={names[0] ?? ''} player={player} now={now} />}
      {owners.length > 1 && showing && achievements.length > 0 && !unlocked && (
        <p className="library-note">
          {STORE_NAMES[showing.store]} saves these on this PC when {showing.label} opens the game’s page there, so some may be missing until then.
        </p>
      )}
      {details && !achievements.length && (details.problem || !isApp) && (
        <section className="game-section">
          <h2>Achievements</h2>
          <p>
            {details.problem ??
              (onlyOwn
                ? 'Games you add yourself have no achievements in Aether, because no store keeps them.'
                : details.achievements
                ? `This game has no achievements on ${names[0]}.`
                : `${names[0]} hasn’t saved any achievements for this game on this PC. If it has some, open the game’s page in ${names[0]}, then come back.`)}
          </p>
        </section>
      )}

      <section className="game-section">
        <h2>About this {game.kind}</h2>
        {details?.about && <p className="about">{details.about}</p>}
        <dl className="facts">
          {game.own && (
            <div>
              <dt>The file you added</dt>
              <dd className="file-path">{game.own.file}</dd>
            </div>
          )}
          {game.own?.options && (
            <div>
              <dt>Launch options</dt>
              <dd className="file-path">{game.own.options}</dd>
            </div>
          )}
          {!onlyOwn && (
            <>
              <div>
                <dt>{isApp ? 'Open from' : 'Play from'}</dt>
                <dd>
                  {game.installedFrom.length > 1 ? (
                    <span className="play-from">
                      {game.installedFrom.map((id) => (
                        <button key={id} type="button" className="button" aria-label={`${isApp ? 'Open' : 'Play'} from ${copyName(id)}`} aria-disabled={started} onClick={started ? undefined : () => play(id)}>
                          {id === 'own' ? 'Your file' : STORE_NAMES[id]}
                        </button>
                      ))}
                    </span>
                  ) : game.installed ? (
                    game.installedFrom[0] === 'own' ? 'Your file' : STORE_NAMES[game.installedFrom[0]!]
                  ) : (
                    stores
                  )}
                </dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{game.installed ? sizeLine(game.sizeBytes) : details ? installSizeLine(details.installSize, names[0]!) : 'Checking…'}</dd>
              </div>
            </>
          )}
          <div>
            <dt>Who can see you {isApp ? 'use it' : 'play'}</dt>
            <dd>
              {onlyOwn ? 'Aether tells no one, and it isn’t from a store that records it.' : `${stores} ${names.length === 1 ? 'records' : 'record'} your ${isApp ? 'time in it' : 'playtime'}. Aether tells no one.`}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <span className="stat-value">{value}</span>
        {note && <span className="stat-note">{note}</span>}
      </dd>
    </div>
  );
}
