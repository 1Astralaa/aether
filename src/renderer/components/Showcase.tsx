import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { CHANGE_KINDS } from '../lib/changelog';
import type { Act } from '../lib/mascot';
import { useHat } from './Hat';
import type { Step } from '../lib/showcase';
import { bubbleFor, journey, stopFor, unitFor, type Box, type Bubble, type Leg, type Point, type Stop } from '../lib/travel';
import { Pose, useQuiet } from './Critter';

interface Props {
  steps: Step[];
  at: number;
  now: Date;
  /** While a game is open Nimbus keeps still, so that Aether does as little as it can. */
  busy: boolean;
  go: (at: number) => void;
  /** Once he has gone. */
  close: () => void;
}

/** How long each word waits for the one before, as in the styles for .bubble. */
const WORD = 45;

const same = (a: object | null, b: object | null) => JSON.stringify(a) === JSON.stringify(b);
const placed = ({ x, y, size }: Point) => `translate(${x}px, ${y}px) scale(${size})`;

/** Words that appear one after another, as if he were saying them. */
function Said({ text, from = 0 }: { text: string; from?: number }) {
  return (
    <>
      <span className="unseen">{text}</span>
      <span aria-hidden="true">
        {text.split(' ').map((word, index) => (
          <span key={index} data-word style={{ '--word': from + index } as CSSProperties}>
            {word}{' '}
          </span>
        ))}
      </span>
    </>
  );
}

/** Nimbus showing what is new. He runs and jumps to each thing, points at it and says what it does. The page can still be used meanwhile. */
export function Showcase({ steps, at, now, busy, go, close }: Props) {
  const step = steps[at]!;
  const last = at === steps.length - 1;
  const layer = useRef<HTMLDivElement>(null);
  const him = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  /** Where he was: on Home, or riding along a download. This is drawn before he leaves it, so he's still there. */
  const [home] = useState(() => {
    const place = document.querySelector('.critter-place');
    const rect = place?.getBoundingClientRect();
    return place && rect && rect.bottom > 0 && rect.bottom < innerHeight ? { rect, unit: parseFloat(getComputedStyle(place).getPropertyValue('--u')) || 0.13 } : null;
  });
  const [ring, setRing] = useState<Box | null>(null);
  const [unit, setUnit] = useState(0.25);
  const [stop, setStop] = useState<Stop | null>(null);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  /** What he's doing on the way. Null once he's there. */
  const [leg, setLeg] = useState<Pick<Leg, 'act' | 'left'> | null>(null);
  const [talking, setTalking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const still = useQuiet() || busy;
  const hat = useHat(now) !== null;
  const { point } = step;

  /** Where he is going, or is. */
  const goal = useRef<Stop | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const moving = useRef<Animation>(undefined);

  /** Where he is this moment, even halfway through a jump. */
  const whereabouts = useCallback((): Point | null => {
    const style = him.current && getComputedStyle(him.current).transform;
    if (!style || style === 'none') return null;
    const { a, e, f } = new DOMMatrix(style);
    return { x: e, y: f, size: a };
  }, []);

  const travel = useCallback((from: Point, to: Point, ground: number, arrived: () => void) => {
    clearTimeout(timer.current);
    moving.current?.cancel();
    const legs = journey(from, to, ground);
    const start = (index: number) => {
      const one = legs[index];
      if (!one || !him.current) {
        setLeg(null);
        arrived();
        return;
      }
      setLeg(one);
      him.current.style.transform = placed(one.path.at(-1)!);
      moving.current = him.current.animate(one.path.map((place) => ({ transform: placed(place) })), one.lasts);
      timer.current = setTimeout(() => start(index + 1), one.lasts);
    };
    start(0);
  }, []);

  const place = useCallback(() => {
    const [room, size] = [layer.current?.getBoundingClientRect(), card.current];
    if (!room || !size || !him.current) return;
    const scale = unitFor(room);
    const page = document.querySelector('.scroller')?.getBoundingClientRect();
    const ground = (page?.bottom ?? room.bottom) - room.top;
    const found = point ? document.querySelector(`[data-show="${point}"]`)?.getBoundingClientRect() : undefined;
    const inView = found && found.width > 0 && found.bottom > room.top && found.top < room.bottom;
    const target = inView ? { x: found.x - room.x, y: found.y - room.y, width: found.width, height: found.height } : null;
    const bubbleSize = { width: size.offsetWidth, height: size.offsetHeight };
    // If what he pointed at has gone, he gets out of the way. Otherwise he's near the middle, a little further along each time.
    const to = stopFor(target, room, ground, bubbleSize, hat, point ? 0.88 : at % 2 ? 0.6 : 0.4);
    setUnit(scale);
    setRing((before) => (same(before, target) ? before : target));
    setBubble((before) => {
      const wanted = bubbleFor(to, target, room, bubbleSize);
      return same(before, wanted) ? before : wanted;
    });
    const before = goal.current;
    if (same(before, to)) return;
    goal.current = to;
    setStop(to);
    const end = { x: to.x, y: to.y, size: 1 };
    const from = whereabouts() ?? (home ? { x: home.rect.left - room.left, y: home.rect.bottom - room.top, size: home.unit / scale } : { x: -400 * scale, y: ground, size: 1 });
    // A small change is the page moving under him, so he stays with it.
    const follows = before && before.on === to.on && Math.hypot(before.x - to.x, before.y - to.y) < 40 && moving.current?.playState !== 'running';
    if (still || follows) {
      him.current.style.transform = placed(end);
      setLeg(null);
      return;
    }
    travel(from, end, ground, () => {});
  }, [at, point, hat, still, home, travel, whereabouts]);

  useLayoutEffect(() => {
    if (leaving) return;
    // Pages can still be loading, and the part can go away once it's pressed. It is brought into view once, so the owner can still scroll.
    let brought = false;
    const find = () => {
      const part = brought ? null : document.querySelector(`[data-show="${point}"]`);
      if (part) {
        part.scrollIntoView({ block: 'nearest' });
        brought = true;
      }
      place();
    };
    find();
    const look = setInterval(find, 250);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { capture: true, passive: true });
    return () => {
      clearInterval(look);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, { capture: true });
    };
  }, [at, point, place, leaving]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      moving.current?.cancel();
    },
    [],
  );

  const open = stop !== null && leg === null && !leaving;
  const words = [step.title, step.say, ...(step.lines ?? []).map(({ text }) => text)].filter(Boolean).join(' ').split(' ').length;
  useEffect(() => {
    if (!open) return;
    setTalking(true);
    const quiet = setTimeout(() => setTalking(false), words * WORD + 200);
    return () => {
      clearTimeout(quiet);
      setTalking(false);
    };
  }, [open, words, at]);

  // Never while the owner is typing. Afterwards the keyboard goes back to where it was.
  const [before] = useState(() => document.activeElement);
  useEffect(() => {
    if (!document.activeElement?.matches('input, select, textarea')) next.current?.focus({ preventScroll: true });
  }, [at]);
  const giveBack = () => {
    if (card.current?.contains(document.activeElement) && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
  };

  /** He runs off the nearer side, and is back on Home after that. */
  const leave = () => {
    if (leaving) return;
    giveBack();
    const [room, from] = [layer.current?.getBoundingClientRect(), whereabouts()];
    if (still || !room || !from) return close();
    setLeaving(true);
    setRing(null);
    const ground = (document.querySelector('.scroller')?.getBoundingClientRect().bottom ?? room.bottom) - room.top;
    travel(from, { x: from.x < room.width / 2 ? -420 * unit : room.width + 420 * unit, y: ground, size: 1 }, ground, close);
  };

  const press = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Escape') leave();
    else if (event.key === 'ArrowRight' && !last) go(at + 1);
    else if (event.key === 'ArrowLeft' && at > 0) go(at - 1);
    else return;
    // Settings uses the same keys to turn its pages.
    event.preventDefault();
  };

  const act: Act = leg?.act ?? (ring && stop?.on === 'cloud' ? 'point' : ring && stop?.on === 'target' ? 'point-down' : step.act);
  const titleWords = step.title.split(' ').length;
  let spoken = titleWords + (step.say?.split(' ').length ?? 0);
  return (
    <div className="showcase" ref={layer} style={{ '--u': `${unit}px` } as CSSProperties}>
      {ring && <div key={at} className="showcase-ring" style={{ left: ring.x, top: ring.y, width: ring.width, height: ring.height }} />}
      <div className="nimbus" ref={him} aria-hidden="true">
        <svg className="nimbus-cloud" data-shown={open && stop.on === 'cloud'} viewBox="0 0 200 64">
          <path d="M26 46A20 20 0 0 1 32 10A28 22 0 0 1 82 7A32 22 0 0 1 134 9A24 20 0 0 1 174 44A22 15 0 0 1 132 51A26 15 0 0 1 80 52A28 16 0 0 1 26 46Z" />
        </svg>
        <div className="critter" data-act={act} data-left={(leg ?? stop)?.left ?? false} data-still={still} data-talking={talking && open} style={{ '--u': `${unit}px` } as CSSProperties}>
          <Pose act={act} now={now} />
        </div>
      </div>
      <section
        ref={card}
        className="bubble"
        aria-label="What’s new, with Nimbus"
        data-open={open}
        data-side={bubble?.side}
        onKeyDown={press}
        style={bubble ? ({ left: bubble.x, top: bubble.y, '--tail': `${bubble.tail}px`, transformOrigin: { left: `100% ${bubble.tail}px`, right: `0 ${bubble.tail}px`, above: `${bubble.tail}px 100%`, below: `${bubble.tail}px 0` }[bubble.side] } as CSSProperties) : undefined}
      >
        <div key={at} className="bubble-words" aria-live="polite">
          {step.version && <p className="bubble-quiet">New in {step.version}</p>}
          <h2>
            <Said text={step.title} />
          </h2>
          {step.say && (
            <p>
              <Said text={step.say} from={titleWords} />
            </p>
          )}
          {step.lines && (
            <ul>
              {step.lines.map(({ kind, text }) => {
                const from = spoken;
                spoken += text.split(' ').length;
                return (
                  <li key={text}>
                    <strong>{CHANGE_KINDS[kind]}</strong> <Said text={text} from={from} />
                  </li>
                );
              })}
            </ul>
          )}
          {step.more ? <p className="bubble-quiet">And {step.more} more in the Changelog.</p> : null}
        </div>
        <div className="bubble-foot">
          <span className="bubble-quiet bubble-count">
            <span className="unseen">Step </span>
            {at + 1} of {steps.length}
          </span>
          {!last && (
            <button type="button" className="button" onClick={leave}>
              Skip
            </button>
          )}
          {at > 0 && (
            <button type="button" className="button" onClick={() => go(at - 1)}>
              Back
            </button>
          )}
          <button type="button" ref={next} className="button bubble-next" onClick={() => (last ? leave() : go(at + 1))}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </section>
    </div>
  );
}
