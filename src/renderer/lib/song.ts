import { useCallback, useEffect, useRef, useState } from 'react';
import type { OverlayBridge, Song, SongButton } from '../../shared/home';

/** What the overlay asks about music. */
export type Music = Pick<OverlayBridge, 'getSong' | 'pressSongButton'>;

/** How often to look for a different song, in milliseconds. */
const LOOK = 1000;
/** How long a program takes to change its song after a button is pressed. */
const CHANGE = 250;

/** What to show after looking again. Between two songs a program can have none for a moment, so one that has only just gone is kept. */
export function afterLook(shown: Song | null, found: Song | null, missed: number): { song: Song | null; missed: number } {
  if (found || !shown) return { song: found, missed: 0 };
  return missed ? { song: null, missed: 0 } : { song: shown, missed: 1 };
}

/** What a button that did nothing says. */
export const notListening = (song: Song) => `${song.app ?? 'The player'} didn’t respond. Try again, or press the button in ${song.app ?? 'the player'} itself.`;

/** What is playing in Spotify or another program, and a way to press its buttons. */
export function useSong(music: Music) {
  const [song, setSong] = useState<Song | null>(null);
  const [problem, setProblem] = useState('');
  /** Looks straight away instead of waiting for its turn. */
  const again = useRef<(soon: number) => void>(() => {});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    /** Goes up when a look is no longer wanted, so that an old answer never replaces a newer one. */
    let turn = 0;
    let shown: Song | null = null;
    let missed = 0;
    const look = async (mine: number) => {
      const found = await music.getSong(shown?.player ?? null).catch(() => null);
      if (mine !== turn) return;
      ({ song: shown, missed } = afterLook(shown, found, missed));
      setSong(shown);
      timer = setTimeout(look, LOOK, mine);
    };
    again.current = (soon) => {
      clearTimeout(timer);
      timer = setTimeout(look, soon, ++turn);
    };
    void look(turn);
    return () => {
      turn = -1;
      clearTimeout(timer);
      again.current = () => {};
    };
  }, [music]);

  const press = useCallback(
    async (on: Song, button: SongButton) => {
      const worked = await music.pressSongButton(on.player, button).catch(() => false);
      setProblem(worked ? '' : notListening(on));
      again.current(CHANGE);
    },
    [music],
  );

  return { song, problem, press };
}
