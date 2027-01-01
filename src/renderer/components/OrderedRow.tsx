import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MOST_LISTED, type LibraryGame } from '../../shared/home';
import { placeBeside } from '../lib/ordered';
import { Cover } from './Cover';
import { GamePicker } from './GamePicker';
import { GameRow } from './GameRow';

interface Props {
  title: string;
  /** What the list is called in a sentence. */
  called: string;
  /** Its name in `data-show`. */
  'data-show': string;
  /** Every id in the list, with any that are hidden. */
  all: string[];
  /** The games to show, in order. */
  games: LibraryGame[];
  /** Games that could be added. */
  library: LibraryGame[];
  /** Missing in the older version. */
  place?: (game: LibraryGame, at: number | null) => Promise<boolean>;
  editing: boolean;
  setEditing: (editing: boolean) => void;
  empty: string;
  /** Their cards. */
  children: ReactNode[];
}

/** A row of numbered games that the owner puts in order. */
export function OrderedRow({ title, called, 'data-show': show, all, games, library, place, editing, setEditing, empty, children }: Props) {
  return (
    <GameRow
      title={title}
      show={show}
      numbered
      link={place && { label: editing ? 'Done' : games.length ? 'Edit list' : 'Choose games', go: () => setEditing(!editing) }}
      empty={empty}
      instead={editing && place ? <Edit called={called} all={all} games={games} library={library} place={place} /> : undefined}
    >
      {children}
    </GameRow>
  );
}

function Edit({ called, all, games, library, place }: { called: string; all: string[]; games: LibraryGame[]; library: LibraryGame[]; place: NonNullable<Props['place']> }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  /** The button to go back to once the list has changed, because moving it in the page can lose the keyboard's place. */
  const pressed = useRef<HTMLElement | null>(null);
  const [said, setSaid] = useState('');
  const shown = games.map((game) => game.id);
  const order = shown.join();
  useLayoutEffect(() => {
    if (pressed.current?.isConnected) pressed.current.focus({ preventScroll: true });
    pressed.current = null;
  }, [order]);
  // Coming from "Choose games", the next thing to do is search.
  const startsEmpty = useRef(!games.length);
  useEffect(() => {
    if (startsEmpty.current) panel.current?.querySelector('input')?.focus({ preventScroll: true });
  }, []);

  const move = async (game: LibraryGame, by: 1 | -1, button: HTMLElement) => {
    const at = placeBeside(all, shown, game.id, by);
    if (at === null) return;
    pressed.current = button;
    if (await place(game, at)) setSaid(`${game.name} is now ${shown.indexOf(game.id) + by + 1} of ${shown.length}.`);
  };

  const remove = (game: LibraryGame, button: HTMLElement) => {
    const line = button.closest('li');
    pressed.current = (line?.nextElementSibling ?? line?.previousElementSibling)?.querySelector<HTMLElement>('[data-remove]') ?? panel.current?.querySelector('input') ?? null;
    void place(game, null);
  };

  const arrow = (game: LibraryGame, by: 1 | -1, stopped: boolean) => (
    <button type="button" className="arrow" aria-label={`Move ${game.name} ${by === 1 ? 'down' : 'up'}`} aria-disabled={stopped} onClick={(event) => !stopped && void move(game, by, event.currentTarget)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={by === 1 ? 'M5 9l7 7 7-7' : 'M5 15l7-7 7 7'} />
      </svg>
    </button>
  );

  return (
    <div className="ordered" ref={panel}>
      <div>
        {games.length > 0 ? (
          <ol>
            {games.map((game, at) => (
              <li key={game.id}>
                <span className="ordered-number" aria-hidden="true">
                  {at + 1}
                </span>
                <Cover src={game.cover} name={game.name} />
                <span className="ordered-name">{game.name}</span>
                {arrow(game, -1, at === 0)}
                {arrow(game, 1, at === games.length - 1)}
                <button type="button" className="button" data-remove aria-label={`Remove ${game.name}`} onClick={(event) => remove(game, event.currentTarget)}>
                  Remove
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p>Search for a game to start {called}.</p>
        )}
        <p className="unseen" role="status">
          {said}
        </p>
      </div>
      <section aria-labelledby={id}>
        <h3 id={id}>Add a game</h3>
        {games.length < MOST_LISTED ? (
          <GamePicker
            label="Add a game"
            library={library.filter((game) => !all.includes(game.id))}
            choose={(chosen) => {
              const game = library.find((one) => one.id === chosen);
              // The button that was pressed goes away.
              panel.current?.querySelector('input')?.focus({ preventScroll: true });
              if (game) void place(game, all.length).then((worked) => worked && setSaid(`${game.name} added.`));
            }}
          />
        ) : (
          <p>That’s all {MOST_LISTED}. Remove one to add another.</p>
        )}
      </section>
    </div>
  );
}
