import { useEffect, useState, useSyncExternalStore } from 'react';
import { STORE_NAMES, type GameDetails, type LibraryGame, type PlayDays, type RunningGame } from '../../shared/home';
import { clockTime, count, lockedOnes, percentUnlocked, rarityLine, timePlayed } from '../lib/game';
import { runningLine } from '../lib/running';
import { onlyTimed, recentPlay, upToDate } from '../lib/timed';
import { Cover } from './Cover';
import { Ride } from './Ride';

/** A game or app that is open, and whose progress to show in it. */
export interface OpenNow {
  /** Already with the times of the account whose progress shows. */
  game: LibraryGame;
  running: RunningGame;
  /** Whose achievements to count, or null for everyone's together. */
  account: string | null;
  /** The name of that account, if there is more than one to tell apart. */
  player?: string;
}

interface Props extends OpenNow {
  /** How many other games are running too. */
  others?: number;
  /** In the bar at the bottom of every page, or as a card on the profile. */
  place: 'bar' | 'card';
  id?: string;
  now: Date;
  load: (gameId: string, account: string | null) => Promise<GameDetails>;
  loadDays?: (gameId: string) => Promise<PlayDays>;
  /** Whether Nimbus keeps the owner company here. He is only ever in one place. */
  nimbus?: boolean;
  open: () => void;
}

/** Whether Aether is the window in use, rather than the game. */
function useInFront(): boolean {
  return useSyncExternalStore(
    (changed) => {
      addEventListener('focus', changed);
      addEventListener('blur', changed);
      return () => {
        removeEventListener('focus', changed);
        removeEventListener('blur', changed);
      };
    },
    () => document.hasFocus(),
  );
}

/** A game or app that is open now, with how it's going. Opens its page. */
export function PlayingBar({ game: saved, running, account, player, others = 0, place, id, now, load, loadDays, nimbus = false, open }: Props) {
  // Undefined until they have loaded, and null if they couldn't.
  const [details, setDetails] = useState<GameDetails | null>();
  const [days, setDays] = useState<PlayDays | null>(null);
  const inFront = useInFront();
  const isApp = saved.kind === 'app';
  // Looks again each minute, because one may have been unlocked since.
  useEffect(() => {
    let current = true;
    load(saved.id, account).then((found) => current && setDetails(found), () => current && setDetails((before) => before ?? null));
    // Aether doesn't time apps.
    if (!isApp) loadDays?.(saved.id).then((found) => current && setDays(found), () => {});
    return () => {
      current = false;
    };
  }, [saved.id, isApp, account, load, loadDays, now]);

  const game = upToDate(saved, days);
  const line = `${runningLine(running, game.kind, now)}${others ? `, and ${others} more` : ''}`;
  const achievements = details?.achievements ?? [];
  const unlocked = achievements.filter((one) => one.unlocked).length;
  const recent = recentPlay(game, days, account);
  const stats = [
    recent && { label: recent.label, value: timePlayed(recent.minutes) },
    game.minutesPlayed ? { label: onlyTimed(game) ? 'Timed by Aether' : player ? `${player}’s total` : 'In total', value: timePlayed(game.minutesPlayed) } : null,
  ].filter((one) => one !== null);
  // Never names a hidden one, because that may spoil the game.
  const next = lockedOnes(achievements).find(({ hidden }) => !hidden);
  const howFar = next?.progress ? `${count(next.progress.done)} of ${count(next.progress.total)}` : next && next.rarity !== null ? rarityLine(next.rarity) : null;
  const tally = achievements.length ? `${count(unlocked)} of ${count(achievements.length)} achievements` : null;
  const hint = !tally ? (running.since && place === 'bar' ? `Started at ${clockTime(running.since)}` : null) : unlocked === achievements.length ? 'Every achievement unlocked' : next ? `Next: ${next.name}${howFar ? `, ${howFar}` : ''}` : null;
  const said = [...stats.map(({ label, value }) => `${label}: ${value}`), tally, hint].filter(Boolean).map((one) => `, ${one}`).join('');
  const track = (
    <span className="progress" data-plain={!tally} aria-hidden="true">
      <span style={{ width: `${percentUnlocked(unlocked, achievements.length)}%` }} />
    </span>
  );

  return (
    <button type="button" id={id} className={place === 'bar' ? 'download-bar playing' : 'playing playing-card'} aria-label={`${game.name}: ${line}${said}. Show its page`} onClick={open}>
      {game.cover && <img className="playing-glow" src={game.cover} alt="" draggable={false} />}
      <span className="playing-cover">
        <Cover src={game.cover} name={game.name} />
      </span>
      <span className="playing-title">
        <span className="playing-name">{game.name}</span>
        <span className="running">{line}</span>
        {place === 'card' && <span className="playing-store">{game.installedFrom.map((store) => STORE_NAMES[store]).join(', ')}</span>}
      </span>
      {details !== undefined && (tally || place === 'bar') && (
        <span className="playing-middle">
          {nimbus ? (
            <Ride status="playing" done={unlocked} at={achievements.length ? unlocked / achievements.length : 0.5} now={now} busy={!inFront}>
              {track}
            </Ride>
          ) : (
            tally && track
          )}
          <span className="playing-words">
            <span>{hint}</span>
            <span>{tally}</span>
          </span>
        </span>
      )}
      <span className="playing-stats">
        {stats.map(({ label, value }) => (
          <span key={label}>
            <span className="card-quiet">{label}</span>
            <span className="playing-value">{value}</span>
          </span>
        ))}
      </span>
      <svg className="playing-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}
