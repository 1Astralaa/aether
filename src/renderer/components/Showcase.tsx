import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { CHANGE_KINDS } from '../lib/changelog';
import { INSET, spotFor, type Box, type Spot, type Step } from '../lib/showcase';
import { Pose, useQuiet } from './Critter';

interface Props {
  steps: Step[];
  at: number;
  now: Date;
  /** While a game is open Nimbus keeps still, so that Aether does as little as it can. */
  busy: boolean;
  go: (at: number) => void;
  close: () => void;
}

/** How long Nimbus takes to run to the next thing. The styles for .showcase have the same. */
const RUN = 700;

const same = (a: object | null, b: object | null) => JSON.stringify(a) === JSON.stringify(b);

/** Nimbus showing what is new, on a card beside the part of the page it's about. The page can still be used meanwhile. */
export function Showcase({ steps, at, now, busy, go, close }: Props) {
  const step = steps[at]!;
  const last = at === steps.length - 1;
  const layer = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [ring, setRing] = useState<Box | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  /** The first time, the card appears in its place instead of flying there from the corner. */
  const [settled, setSettled] = useState(false);
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(false);
  const stood = useRef<number | null>(null);
  const still = useQuiet() || busy;
  const { point } = step;
  const shows = spot !== null;

  const place = useCallback(() => {
    const [room, size] = [layer.current?.getBoundingClientRect(), card.current];
    if (!room || !size) return;
    const found = point ? document.querySelector(`[data-show="${point}"]`)?.getBoundingClientRect() : undefined;
    const inView = found && found.width > 0 && found.bottom > room.top && found.top < room.bottom;
    const target = inView ? { x: found.x - room.x, y: found.y - room.y, width: found.width, height: found.height } : null;
    const to = spotFor(target, { width: size.offsetWidth, height: size.offsetHeight }, room, point !== undefined);
    const stands = to.x + INSET + to.at * (size.offsetWidth - 2 * INSET);
    if (stood.current !== null && Math.abs(stands - stood.current) > 1) setLeft(stands < stood.current);
    stood.current = stands;
    setRing((before) => (same(before, target) ? before : target));
    setSpot((before) => (same(before, to) ? before : to));
  }, [point]);

  useLayoutEffect(() => {
    document.querySelector(`[data-show="${point}"]`)?.scrollIntoView({ block: 'nearest' });
    place();
    // Pages can still be loading, and the part can go away once it's pressed.
    const timer = setInterval(place, 250);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { capture: true, passive: true });
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, { capture: true });
    };
  }, [at, point, place]);

  const from = useRef(at);
  useEffect(() => {
    if (from.current === at) return;
    from.current = at;
    setRunning(true);
    const timer = setTimeout(() => setRunning(false), RUN);
    return () => clearTimeout(timer);
  }, [at]);

  // Afterwards the keyboard goes back to where it was.
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  // Once the card has a place, because nothing can have the keyboard before it shows. Never while the owner is typing.
  useEffect(() => {
    if (!document.activeElement?.matches('input, select, textarea')) next.current?.focus({ preventScroll: true });
  }, [at, shows]);

  useEffect(() => {
    if (!shows) return;
    const timer = setTimeout(() => setSettled(true), 50);
    return () => clearTimeout(timer);
  }, [shows]);

  const press = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowRight' && !last) go(at + 1);
    else if (event.key === 'ArrowLeft' && at > 0) go(at - 1);
    else return;
    // Settings uses the same keys to turn its pages.
    event.preventDefault();
  };

  const act = running && !still ? 'run' : step.act;
  return (
    <div className="showcase" ref={layer}>
      {ring && <div key={at} className="showcase-ring" style={{ left: ring.x, top: ring.y, width: ring.width, height: ring.height }} />}
      <section ref={card} data-settled={settled} aria-label="What’s new, with Nimbus" onKeyDown={press} style={spot ? { transform: `translate(${spot.x}px, ${spot.y}px)` } : { visibility: 'hidden' }}>
        <div className="critter" data-act={act} data-left={left && act === 'run'} data-still={still} aria-hidden="true" style={{ '--at': spot?.at ?? 0.5, '--lasts': `${RUN}ms` } as CSSProperties}>
          <span className="critter-place">
            <Pose act={act} now={now} />
          </span>
        </div>
        <div className="showcase-words" aria-live="polite">
          {step.version && <p className="showcase-version">New in {step.version}</p>}
          <h2>{step.title}</h2>
          {step.say && <p>{step.say}</p>}
          {step.lines && (
            <ul>
              {step.lines.map(({ kind, text }) => (
                <li key={text}>
                  <strong>{CHANGE_KINDS[kind]}</strong> {text}
                </li>
              ))}
            </ul>
          )}
          {step.more ? <p className="showcase-version">And {step.more} more in the Changelog.</p> : null}
        </div>
        <div className="showcase-foot">
          <span className="showcase-count">
            <span className="unseen">Step </span>
            {at + 1} of {steps.length}
          </span>
          {!last && (
            <button type="button" className="button" onClick={close}>
              Skip
            </button>
          )}
          {at > 0 && (
            <button type="button" className="button" onClick={() => go(at - 1)}>
              Back
            </button>
          )}
          <button type="button" ref={next} className="button showcase-next" onClick={() => (last ? close() : go(at + 1))}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </section>
    </div>
  );
}
