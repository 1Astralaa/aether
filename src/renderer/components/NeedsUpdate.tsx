import { useContext } from 'react';
import type { LibraryGame } from '../../shared/home';
import { updateLine, UpdatesNow } from '../lib/updates';

/** Says that a game's store has an update for it, or nothing if it hasn't. */
export function NeedsUpdate({ game }: { game: LibraryGame }) {
  const update = useContext(UpdatesNow).get(game.id);
  if (!update) return null;
  return (
    <p className="needs-update">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4v12M6 11l6 6 6-6M5 21h14" />
      </svg>
      {updateLine(update, game)}
    </p>
  );
}
