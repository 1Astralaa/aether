import { useState } from 'react';
import type { Achievement } from '../../shared/home';
import { count, dayLabel, lockedOnes, percentUnlocked, rarityLine, unlockedOnes } from '../lib/game';
import { Progress } from './Progress';

type Show = 'all' | 'unlocked' | 'locked';

/** How many of each kind to show before the owner asks for the rest. */
const FIRST = 6;

/** `player` says whose they are, such as "by Alt", if more than one has the game. The caller must give this a new `key` for each game, so a choice doesn't carry over. */
export function Achievements({ achievements, store, player, now }: { achievements: Achievement[]; store: string; player?: string; now: Date }) {
  const [show, setShow] = useState<Show>('all');
  const [revealed, setRevealed] = useState<string[]>([]);
  const unlocked = unlockedOnes(achievements);
  const locked = lockedOnes(achievements);
  const total = achievements.length;
  const where = player ? `${store} ${player}` : store;
  const percent = percentUnlocked(unlocked.length, total);

  const list = (title: string, all: Achievement[], kind: Exclude<Show, 'all'>) => {
    if (!all.length || (show !== 'all' && show !== kind)) return null;
    const shown = show === 'all' ? all.slice(0, FIRST) : all;
    return (
      <section key={kind} className="achievement-group">
        <div className="achievement-group-head">
          <h3>{title}</h3>
          {shown.length < all.length && (
            <button type="button" className="link" onClick={() => setShow(kind)}>
              See all {count(all.length)} {kind}
            </button>
          )}
        </div>
        <ul className="achievements">
          {shown.map((one) => (
            <Row key={one.id} achievement={one} now={now} revealed={revealed.includes(one.id)} reveal={() => setRevealed([...revealed, one.id])} />
          ))}
        </ul>
      </section>
    );
  };

  const choice = (id: Show, label: string, amount: number) => (
    <button type="button" className="chip" aria-pressed={show === id} disabled={!amount} onClick={() => setShow(id)}>
      {label} <span>{count(amount)}</span>
    </button>
  );

  return (
    <section className="game-section" aria-labelledby="achievements-title">
      <div className="achievements-head">
        <div>
          <h2 id="achievements-title">Achievements</h2>
          <p>
            {unlocked.length === total ? `All ${count(total)} unlocked on ${where}` : `${count(unlocked.length)} of ${count(total)} unlocked on ${where}, ${percent}%`}
          </p>
        </div>
        <div className="achievement-choices" role="group" aria-label="Which achievements to show">
          {choice('all', 'All', total)}
          {choice('unlocked', 'Unlocked', unlocked.length)}
          {choice('locked', 'Locked', locked.length)}
        </div>
      </div>
      {list(show === 'all' ? 'Latest unlocked' : 'Unlocked, newest first', unlocked, 'unlocked')}
      {list(show === 'all' ? 'Next to unlock' : 'Locked, closest first', locked, 'locked')}
    </section>
  );
}

function Row({ achievement, now, revealed, reveal }: { achievement: Achievement; now: Date; revealed: boolean; reveal: () => void }) {
  const { name, description, unlocked, unlockedAt, progress, rarity, picture } = achievement;
  const secret = achievement.hidden && !unlocked && !revealed;
  return (
    <li className="achievement">
      <Picture src={secret ? null : picture} unlocked={unlocked} />
      <div className="achievement-text">
        <h4 className="card-name">{secret ? 'Hidden achievement' : name}</h4>
        <p className="card-quiet">{secret ? 'Its details may spoil the game.' : description}</p>
        {secret && (
          <button type="button" className="link" onClick={reveal}>
            Reveal
          </button>
        )}
        {progress && !secret && (
          <div className="achievement-progress">
            <Progress label={`${name} progress`} value={Math.floor((progress.done / progress.total) * 100)} />
            <span>
              {count(progress.done)} of {count(progress.total)}
            </span>
          </div>
        )}
      </div>
      <p className="achievement-side">
        <span>{unlocked ? (unlockedAt ? dayLabel(unlockedAt, now) : 'Unlocked') : 'Locked'}</span>
        {rarity !== null && <span className="card-quiet">{rarityLine(rarity)}</span>}
      </p>
    </li>
  );
}

/** The game's own picture, or a trophy or padlock if Steam hasn't saved it. */
export function Picture({ src, unlocked }: { src: string | null; unlocked: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (src && src !== broken) return <img className="achievement-picture" src={src} alt="" loading="lazy" draggable={false} onError={() => setBroken(src)} />;
  return (
    <span className="achievement-picture" data-unlocked={unlocked}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {unlocked ? (
          <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8.5 20h7" />
        ) : (
          <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
        )}
      </svg>
    </span>
  );
}
