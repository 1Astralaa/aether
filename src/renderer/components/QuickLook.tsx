import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LibraryGame } from '../../shared/home';
import { dayLabel } from '../lib/game';
import { sizeLine, type GameProgress } from '../lib/library';
import { placeLook, timeLabel, timeLine, unlockedLine } from '../lib/look';
import { Progress } from './Progress';

interface Props {
  games: LibraryGame[];
  /** Null until it's loaded. */
  progress: GameProgress | null;
  /** Asks for it, or for it again after a scan. */
  ask: () => void;
  now: Date;
}

/** Long enough that moving the mouse across the page shows nothing. */
const REST = 600;
const ID = 'quick-look';

/** A game's card, if this is its cover. */
const coverAt = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-game] > .card-open') : null);

/** A game's time, size and achievements beside its cover, once the mouse or the keyboard has rested there. It works for the cards on every page. */
export function QuickLook({ games, progress, ask, now }: Props) {
  const [cover, setCover] = useState<HTMLElement | null>(null);
  const look = useRef<HTMLDivElement>(null);
  const latest = useRef({ ask, showing: false });
  useEffect(() => {
    latest.current = { ask, showing: cover !== null };
  });

  useEffect(() => {
    let timer = 0;
    let resting: HTMLElement | null = null;
    /** The card the keyboard is on, until the mouse is used. */
    let focused: HTMLElement | null = null;
    let at = '';
    const leave = () => {
      clearTimeout(timer);
      resting = null;
      setCover(null);
    };
    const rest = (on: HTMLElement | null) => {
      if (on === resting) return;
      leave();
      if (!on) return;
      resting = on;
      timer = window.setTimeout(() => {
        if (!on.isConnected) return;
        latest.current.ask();
        setCover(on);
      }, REST);
    };
    const over = (event: PointerEvent) => {
      const before = at;
      at = `${event.clientX} ${event.clientY}`;
      // The page moved under a mouse that is still, because the keyboard went to a card.
      if (focused && at === before) return;
      focused = null;
      // A button is down while a cover is dragged.
      if (event.pointerType === 'mouse' && !event.buttons) rest(coverAt(event.target));
    };
    const focus = (event: FocusEvent) => {
      focused = event.target instanceof Element && event.target.matches(':focus-visible') ? coverAt(event.target) : null;
      rest(focused);
    };
    const mouse = () => {
      focused = null;
      leave();
    };
    /** Going to a card with the keyboard can scroll the page, so this waits for that to end. */
    const scroll = () => {
      leave();
      rest(focused);
    };
    const key = (event: KeyboardEvent) => {
      // Only closes this, and doesn't also go back a page.
      if (event.key === 'Escape' && latest.current.showing) {
        event.preventDefault();
        event.stopPropagation();
      }
      leave();
    };
    const stop = new AbortController();
    const { signal } = stop;
    window.addEventListener('pointerover', over, { signal });
    document.documentElement.addEventListener('pointerleave', leave, { signal });
    window.addEventListener('focusin', focus, { signal });
    window.addEventListener('keydown', key, { capture: true, signal });
    for (const name of ['pointerdown', 'wheel', 'resize', 'blur']) window.addEventListener(name, mouse, { capture: true, passive: true, signal });
    window.addEventListener('scroll', scroll, { capture: true, passive: true, signal });
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, []);

  const game = cover?.isConnected ? games.find(({ id }) => id === cover.parentElement?.dataset.game) : undefined;

  // Measured each time, because the achievements can arrive later and make it taller.
  useLayoutEffect(() => {
    const el = look.current;
    if (!el || !cover) return;
    const { left, top } = placeLook(cover.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }, cover.closest('.library-list') !== null);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  });
  useEffect(() => {
    if (!cover || !game) return;
    cover.setAttribute('aria-describedby', ID);
    return () => cover.removeAttribute('aria-describedby');
  }, [cover, game]);

  if (!game) return null;
  const achievements = game.kind === 'game' ? unlockedLine(game, progress) : null;
  return (
    <div ref={look} id={ID} role="tooltip" className="quick-look">
      <p className="card-name">{game.name}</p>
      <dl>
        <div>
          <dt>{timeLabel(game)}</dt>
          <dd>{timeLine(game)}</dd>
        </div>
        {game.lastPlayed && (
          <div>
            <dt>{game.kind === 'app' ? 'Last opened' : 'Last played'}</dt>
            <dd>{dayLabel(game.lastPlayed, now)}</dd>
          </div>
        )}
        <div>
          <dt>Size</dt>
          <dd>{game.installed ? sizeLine(game.sizeBytes) : 'Not installed'}</dd>
        </div>
        {achievements && (
          <div>
            <dt>Achievements</dt>
            <dd>{achievements.text}</dd>
          </div>
        )}
      </dl>
      {achievements?.share !== undefined && <Progress label="Achievements unlocked" value={achievements.share} />}
    </div>
  );
}
