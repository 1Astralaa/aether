import { useEffect } from 'react';

/** What makes a click when it's pressed. */
const PRESSED = 'button, a[href], select, summary, [role="button"], input:is([type="checkbox"], [type="radio"], [type="range"])';
/** The keys that go from one thing to the next. */
const MOVES = ['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];

/** Each slides from one pitch to another, in hertz, and fades. They are far quieter than a pop-up's. */
const SOUNDS = {
  press: { from: 540, to: 300, volume: 0.06, seconds: 0.055 },
  move: { from: 900, to: 760, volume: 0.02, seconds: 0.03 },
};

export type MenuSound = keyof typeof SOUNDS;

/** The sound something makes when it's pressed, or null. One that can't be used stays quiet. */
export function pressSound(target: Pick<Element, 'closest'>): MenuSound | null {
  const pressed = target.closest(PRESSED);
  return pressed && !pressed.matches(':disabled, [aria-disabled="true"]') ? 'press' : null;
}

let context: AudioContext | undefined;
let resting: ReturnType<typeof setTimeout> | undefined;

/** Made here and now, so there is no file to load. */
export function playMenuSound(sound: MenuSound): void {
  const { from, to, volume, seconds } = SOUNDS[sound];
  context ??= new AudioContext({ latencyHint: 'interactive' });
  void context.resume();
  const start = context.currentTime;
  const tone = new OscillatorNode(context, { type: 'sine', frequency: from });
  tone.frequency.exponentialRampToValueAtTime(to, start + seconds);
  const fade = new GainNode(context, { gain: 0 });
  // Not from nothing at once, because that crackles.
  fade.gain.linearRampToValueAtTime(volume, start + 0.003);
  fade.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  tone.connect(fade).connect(context.destination);
  tone.start(start);
  tone.stop(start + seconds);
  // Otherwise the sound card stays awake.
  clearTimeout(resting);
  resting = setTimeout(() => void context?.suspend(), 4000);
}

/** Makes a soft click as the owner presses things, and a softer one as the keyboard moves. */
export function useMenuSounds(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    let moving = false;
    const press = (event: MouseEvent) => {
      // Aether presses some buttons itself.
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const sound = pressSound(event.target);
      if (sound) playMenuSound(sound);
    };
    const key = (event: KeyboardEvent) => {
      moving = MOVES.includes(event.key);
      // Only what moves straight away is because of the key.
      if (moving) setTimeout(() => (moving = false));
    };
    const focus = () => {
      if (!moving) return;
      moving = false;
      playMenuSound('move');
    };
    document.addEventListener('click', press, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('focusin', focus);
    return () => {
      document.removeEventListener('click', press, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('focusin', focus);
    };
  }, [on]);
}
