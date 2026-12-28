import { useEffect, useRef, useState } from 'react';
import { SOUNDS, type Sound, type SoundChoice } from '../../shared/home';

interface Props {
  sound: SoundChoice;
  chooseSound: (sound: Sound) => void;
  setVolume: (volume: number) => Promise<void>;
  addSound: (file: File) => Promise<void>;
}

const NAMES = { tap: 'Tap', glass: 'Glass', velvet: 'Velvet', dawn: 'Dawn' };

/** Which sound a pop-up makes, and using one of the owner's own. */
export function SoundRows({ sound, chooseSound, setVolume, addSound }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const add = async (file: File | undefined) => {
    if (!file) return;
    setAdding(true);
    await addSound(file);
    setAdding(false);
  };
  const slider = useRef<HTMLInputElement>(null);
  /** Where the slider is while it moves. */
  const [moving, setMoving] = useState<number | null>(null);
  const volume = moving ?? sound.volume;
  useEffect(() => {
    // React's onChange runs for every step of a drag. This only runs once the slider is let go, so it plays once.
    const letGo = async () => {
      await setVolume(Number(slider.current!.value));
      setMoving(null);
    };
    const element = slider.current;
    element?.addEventListener('change', letGo);
    return () => element?.removeEventListener('change', letGo);
  });
  const chip = (each: Sound, name: string) => (
    <button key={each} type="button" className="chip" aria-pressed={sound.chosen === each} onClick={() => chooseSound(each)}>
      <span className="sound-name">{name}</span>
    </button>
  );

  return (
    <>
      <li className="setting setting-sounds">
        <p>
          <strong id="which-sound">Which sound</strong>
          <span className="setting-note">Choose one to hear it.</span>
        </p>
        <div className="setting-buttons" role="group" aria-labelledby="which-sound">
          {SOUNDS.map((each) => chip(each, NAMES[each]))}
          {sound.own !== null && chip('own', sound.own)}
        </div>
      </li>
      <li className="setting">
        <p>
          <strong>Volume</strong>
          <span>{volume}%</span>
        </p>
        <input ref={slider} type="range" className="volume" aria-label="Pop-up sound volume" aria-valuetext={`${volume}%`} min="5" max="100" step="5" value={volume} onChange={(event) => setMoving(Number(event.target.value))} />
      </li>
      <li className="setting">
        <p>
          <strong>Your own sound</strong>
          <span className="setting-note">An MP3, WAV, OGG, FLAC or M4A file. Aether keeps its own copy of the first 6 seconds, at about the same volume as the others.</span>
        </p>
        <input
          ref={picker}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a"
          hidden
          onChange={(event) => {
            void add(event.target.files?.[0]);
            // So that choosing the same file again still counts.
            event.target.value = '';
          }}
        />
        <button type="button" className="button" aria-label="Choose your own sound file" aria-disabled={adding} onClick={() => !adding && picker.current?.click()}>
          {adding ? 'Adding…' : 'Choose file'}
        </button>
      </li>
    </>
  );
}
