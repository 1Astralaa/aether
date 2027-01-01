import { useState } from 'react';
import type { LibraryGame } from '../../shared/home';
import { searchGames, sortGames } from '../lib/library';
import { Cover } from './Cover';

const MOST_OFFERED = 6;

interface Props {
  /** What is being chosen. */
  label: string;
  library: LibraryGame[];
  choose: (id: string) => void;
  /** Whether to wait for the owner to type, so that the choices give nothing away. */
  waits?: boolean;
  placeholder?: string;
}

/** A search for one of the owner's games, with the ones played last first. */
export function GamePicker({ label, library, choose, waits = false, placeholder = 'Search your games' }: Props) {
  const [query, setQuery] = useState('');
  const idle = waits && !query.trim();
  const offered = idle ? [] : sortGames(searchGames(library, query), 'recent').slice(0, MOST_OFFERED);
  const pick = (id: string) => {
    setQuery('');
    choose(id);
  };
  return (
    <div className="compare-picker">
      <input type="search" className="name-field" aria-label={`${label}: search your games`} placeholder={placeholder} autoComplete="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
      {offered.length ? (
        <ul>
          {offered.map((game) => (
            <li key={game.id}>
              <button type="button" onClick={() => pick(game.id)}>
                {!waits && <Cover src={game.cover} name={game.name} />}
                <span>{game.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !idle && <p>{query.trim() ? `No games match “${query.trim()}”.` : 'There are no other games in your library yet.'}</p>
      )}
    </div>
  );
}
