import type { LibraryGame, RunningGame } from '../../shared/home';
import { runningLine } from '../lib/running';
import { Cover } from './Cover';

interface Props {
  game: LibraryGame;
  running: RunningGame;
  /** How many other games are running too. */
  others: number;
  now: Date;
  open: () => void;
}

/** Sits at the bottom of every page while a game is running. Opens the game's page. */
export function PlayingBar({ game, running, others, now, open }: Props) {
  const line = `${runningLine(running, game.kind, now)}${others ? `, and ${others} more` : ''}`;
  return (
    <button type="button" className="download-bar" aria-label={`${game.name}: ${line}. Show its page`} onClick={open}>
      <span className="download-cover">
        <Cover src={game.cover} name="" />
      </span>
      <span className="download-title">
        <span className="card-name">{game.name}</span>
        <span className="running">{line}</span>
      </span>
    </button>
  );
}
