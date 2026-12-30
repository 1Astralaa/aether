import { useEffect, useRef, useState } from 'react';
import { STORE_NAMES, type LibraryGame } from '../../shared/home';
import { offered } from '../lib/join';
import { Cover } from './Cover';

interface Props {
  id: string;
  game: LibraryGame;
  /** Every card it could be joined with. */
  others: LibraryGame[];
  /** Gives false if it didn't work. */
  join: (other: LibraryGame) => Promise<boolean>;
  close: () => void;
}

/** Where the owner says which other card is the same game. */
export function JoinGame({ id, game, others, join, close }: Props) {
  const [query, setQuery] = useState('');
  const [joining, setJoining] = useState(false);
  const panel = useRef<HTMLElement>(null);
  // Tells a screen reader what opened, and starts keyboard use from here.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  const found = offered(game, others, query);

  const choose = async (other: LibraryGame) => {
    setJoining(true);
    if (await join(other)) close();
    else setJoining(false);
  };

  return (
    <section id={id} className="edit-collection join-game" ref={panel} tabIndex={-1} aria-label={`Join ${game.name} with another card`}>
      <p>Is this {game.kind} in your library twice, under two names? Choose the other card and Aether shows them as one, with their playtime added up. Your stores don’t change, and you can separate them again.</p>
      <input type="search" className="name-field" aria-label="Find the other card" placeholder="Find the other card" autoComplete="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
      <button type="button" className="button" onClick={close}>
        Cancel
      </button>
      {found.length ? (
        <ul>
          {found.map((other) => (
            <li key={other.id}>
              <Cover src={other.cover} name={other.name} />
              <div>
                <h2 className="card-name">{other.name}</h2>
                <p className="card-quiet">{other.stores.map((store) => STORE_NAMES[store]).join(', ')}</p>
              </div>
              <button type="button" className="button" aria-label={`Join with ${other.name}`} aria-disabled={joining} onClick={joining ? undefined : () => void choose(other)}>
                Join
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="join-none">{query.trim() ? `Nothing from another store matches “${query.trim()}”.` : 'Nothing has a similar name. Search for the other card.'}</p>
      )}
    </section>
  );
}
