import { useId } from 'react';
import type { LibraryGame, RunningGame } from '../../shared/home';
import { clockTime, dayLabel, timePlayed } from '../lib/game';
import { timeLine } from '../lib/home';
import { runningLine } from '../lib/running';
import { onlyTimed } from '../lib/timed';
import { Cover } from './Cover';
import { Critter } from './Critter';
import { cardId } from './GameCard';
import { NeedsUpdate } from './NeedsUpdate';

/** Tells its picture apart from the same game's card in the rows below. */
const ROW = 'last-';

interface Props {
  title: string;
  game: LibraryGame;
  now: Date;
  /** Missing if it isn't open. */
  running?: RunningGame;
  /** Whether the mascot lives on the top edge. It needs the room above that only the first row has. */
  mascot: boolean;
  /** Whether any game is open, so that he keeps still. */
  busy: boolean;
  open: (game: LibraryGame, row: string) => void;
  play: () => void;
  install: () => void;
}

/** The game played last, with its wide picture and how long that was. */
export function LastPlayed({ title, game, now, running, mascot, busy, open, play, install }: Props) {
  const id = useId();
  const { lastPlayed, lastSession, minutesPlayed } = game;
  const action = running ? 'Playing' : game.installed ? 'Play' : 'Install';
  return (
    <section className="game-row" aria-labelledby={id}>
      <div className="row-head">
        <h2 id={id}>{title}</h2>
      </div>
      {mascot && (
        <div className="peek">
          <Critter now={now} busy={busy} roams />
        </div>
      )}
      <div className="last-played">
        <button type="button" className="card-open" id={cardId(game.id, ROW)} aria-label={`About ${game.name}`} onClick={() => open(game, ROW)}>
          <Cover src={game.hero ?? game.cover} name={game.name} />
        </button>
        <div className="last-text">
          <h3>{game.name}</h3>
          {running ? <p className="running">{runningLine(running, game.kind, now)}</p> : <NeedsUpdate game={game} />}
          <dl>
            {!running && lastPlayed && (
              <div>
                <dt>{lastSession ? 'Last session' : 'Last played'}</dt>
                <dd>
                  <span className="stat-value">{lastSession ? (lastSession.minutes ? timePlayed(lastSession.minutes) : 'Under a minute') : dayLabel(lastPlayed, now)}</span>
                  <span className="stat-note">{lastSession ? `Ended ${timeLine(lastSession.ended, now)}` : `At ${clockTime(lastPlayed)}`}</span>
                </dd>
              </div>
            )}
            {minutesPlayed !== null && (
              <div>
                <dt>{onlyTimed(game) ? 'Timed by Aether' : 'In total'}</dt>
                <dd>
                  <span className="stat-value">{timePlayed(minutesPlayed)}</span>
                </dd>
              </div>
            )}
          </dl>
          <button type="button" className="play-large" aria-label={`${action} ${game.name}`} aria-disabled={running !== undefined} onClick={running ? undefined : game.installed ? play : install}>
            {action}
          </button>
        </div>
      </div>
    </section>
  );
}
