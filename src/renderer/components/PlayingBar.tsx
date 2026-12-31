import { useEffect, useState } from 'react';
import { STORE_NAMES, type GameDetails, type LibraryGame, type RunningGame } from '../../shared/home';
import { count, percentUnlocked, timePlayed } from '../lib/game';
import { runningLine } from '../lib/running';
import { onlyTimed } from '../lib/timed';
import { Cover } from './Cover';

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
  open: () => void;
}

/** A game or app that is open now, with how it's going. Opens its page. */
export function PlayingBar({ game, running, account, player, others = 0, place, id, now, load, open }: Props) {
  const [details, setDetails] = useState<GameDetails | null>(null);
  // Looks again each minute, because one may have been unlocked since.
  useEffect(() => {
    let current = true;
    load(game.id, account).then((found) => current && setDetails(found), () => {});
    return () => {
      current = false;
    };
  }, [game.id, account, load, now]);

  const line = `${runningLine(running, game.kind, now)}${others ? `, and ${others} more` : ''}`;
  const achievements = details?.achievements ?? [];
  const unlocked = achievements.filter((one) => one.unlocked).length;
  const stats = [
    game.minutesTwoWeeks ? { label: 'Last 14 days', value: timePlayed(game.minutesTwoWeeks) } : null,
    game.minutesPlayed ? { label: onlyTimed(game) ? 'Timed by Aether' : player ? `${player}’s total` : 'In total', value: timePlayed(game.minutesPlayed) } : null,
    achievements.length ? { label: 'Achievements', value: `${count(unlocked)} of ${count(achievements.length)}`, done: percentUnlocked(unlocked, achievements.length) } : null,
  ].filter((one) => one !== null);
  const said = stats.map(({ label, value }) => `, ${label}: ${value}`).join('');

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
      <span className="playing-stats">
        {stats.map(({ label, value, done }) => (
          <span key={label}>
            <span className="card-quiet">{label}</span>
            <span className="playing-value">{value}</span>
            {done !== undefined && (
              <span className="progress">
                <span style={{ width: `${done}%` }} />
              </span>
            )}
          </span>
        ))}
      </span>
      <svg className="playing-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}
