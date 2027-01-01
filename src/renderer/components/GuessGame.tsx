import { useEffect, useRef, useState } from 'react';
import type { Guessing, LibraryGame, RunningGame } from '../../shared/home';
import { blurOf, canBeGuessed, dayOf, givenUp, guessed, hints, LEAST_TO_GUESS, MOST_GUESSES, puzzleFor, resultLine } from '../lib/guess';
import { cardId } from './GameCard';
import { GamePicker } from './GamePicker';

interface Props {
  /** Every game that isn't hidden. */
  library: LibraryGame[];
  running: RunningGame[];
  now: Date;
  load: () => Promise<Guessing | null>;
  save: (guessing: Guessing) => Promise<void>;
  open: (game: LibraryGame, row?: string) => void;
}

const ROW = 'guess-';

/** One blurred cover a day, from the owner's own games. It gets clearer with each wrong guess. */
export function GuessGame({ library, now, load, save, open }: Props) {
  /** Undefined until it's loaded. */
  const [saved, setSaved] = useState<Guessing | null | undefined>();
  const result = useRef<HTMLHeadingElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    let current = true;
    // If it can't be loaded, today's can still be played.
    load().then((found) => current && setSaved(found), () => current && setSaved(null));
    return () => {
      current = false;
    };
  }, [load]);

  const games = library.filter(canBeGuessed);
  const puzzle = saved === undefined ? undefined : puzzleFor(dayOf(now), saved, games);
  const over = puzzle ? puzzle.state !== 'playing' : false;
  useEffect(() => {
    // The search goes away, so keep the keyboard's place.
    if (over && answered.current) result.current?.focus({ preventScroll: true });
    answered.current = false;
  }, [over]);

  if (puzzle === undefined) return null;
  if (puzzle === null) return <p>This needs at least {LEAST_TO_GUESS} games with a cover in your library.</p>;
  const answer = library.find(({ id }) => id === puzzle.game);
  if (!answer) return <p>You’ve finished today’s puzzle. {resultLine(puzzle)}</p>;

  const change = (next: Guessing) => {
    answered.current = next.state !== 'playing';
    setSaved(next);
    void save(next);
  };
  const wrong = puzzle.guesses.flatMap((id) => library.find((game) => game.id === id && id !== answer.id && game.name !== answer.name) ?? []);

  return (
    <div className="guess">
      <div className="guess-picture">
        <img src={answer.cover!} alt={over ? answer.name : 'Today’s cover, blurred'} draggable={false} style={{ filter: over ? undefined : `blur(${blurOf(puzzle)}px)` }} />
      </div>
      <div className="guess-side">
        {over ? (
          <>
            <h3 ref={result} tabIndex={-1}>
              {puzzle.state === 'solved' ? `Yes, it’s ${answer.name}!` : `It was ${answer.name}.`}
            </h3>
            <p>{resultLine(puzzle)}</p>
            <button type="button" className="button" id={cardId(answer.id, ROW)} onClick={() => open(answer, ROW)}>
              Open game page
            </button>
          </>
        ) : (
          <>
            <h3>Which of your games is this?</h3>
            <div role="status">
              <p>
                {wrong.length > 0 && `It isn’t ${wrong.at(-1)!.name}. `}Guess {puzzle.guesses.length + 1} of {MOST_GUESSES}.
              </p>
              {hints(puzzle, answer, now).map((hint) => (
                <p key={hint}>{hint}</p>
              ))}
            </div>
            <GamePicker
              label="Your guess"
              placeholder="Type a game’s name"
              waits
              library={library.filter(({ id }) => !puzzle.guesses.includes(id))}
              choose={(id) => {
                const guess = library.find((game) => game.id === id);
                if (guess) change(guessed(puzzle, guess, answer));
              }}
            />
            <button type="button" className="link" onClick={() => change(givenUp(puzzle))}>
              Show me the answer
            </button>
          </>
        )}
        {wrong.length > 0 && <p className="card-quiet">Not it: {wrong.map(({ name }) => name).join(', ')}</p>}
      </div>
    </div>
  );
}
