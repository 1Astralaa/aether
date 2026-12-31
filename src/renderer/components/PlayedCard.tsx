import { useEffect, useRef } from 'react';
import type { JustPlayed, LibraryGame } from '../../shared/home';
import { rarityLine, timePlayed } from '../lib/game';
import { playedWhen, unlockedLine } from '../lib/played';
import { Picture } from './Achievements';
import { Cover } from './Cover';
import { Overlay } from './Overlay';

const TITLE_ID = 'just-played-title';

interface Props {
  played: JustPlayed;
  game: LibraryGame;
  close: () => void;
  openGame: () => void;
}

/** Shows how long the game that has just closed was played, and what was unlocked, in front of Home. */
export function PlayedCard({ played, game, close, openGame }: Props) {
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => done.current?.focus({ preventScroll: true }), []);
  const { achievements } = played;
  const line = unlockedLine(played);

  return (
    <Overlay kind="played" labelledBy={TITLE_ID} close={close}>
      <div className="hero">
        <Cover src={game.hero ?? game.cover} name={game.name} />
      </div>
      <h1 id={TITLE_ID}>{game.name}</h1>
      <p className="played-lead">You played for</p>
      <p className="played-time">{timePlayed(played.minutes)}</p>
      <p className="played-when">{playedWhen(played)}</p>
      {line && (
        <section aria-label="Achievements">
          {achievements?.length ? <h2>{line}</h2> : <p className="played-when">{line}</p>}
          {achievements && achievements.length > 0 && (
            <ul>
              {achievements.map(({ id, name, description, picture, rarity }) => (
                <li key={id} className="achievement">
                  <Picture src={picture} unlocked />
                  <div className="achievement-text">
                    <h3 className="card-name">{name}</h3>
                    {description && <p className="card-quiet">{description}</p>}
                  </div>
                  {rarity !== null && <p className="achievement-side card-quiet">{rarityLine(rarity)}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <div className="played-buttons">
        <button type="button" className="button" onClick={openGame}>
          Open game page
        </button>
        <button type="button" className="button button-main" ref={done} onClick={close}>
          Done
        </button>
      </div>
    </Overlay>
  );
}
