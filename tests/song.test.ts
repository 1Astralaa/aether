import { expect, it } from 'vitest';
import { afterLook, notListening } from '../src/renderer/lib/song';
import { toMusic, type Act, type Moment } from '../src/renderer/lib/mascot';
import type { Song } from '../src/shared/home';

const song: Song = { player: 'Spotify.exe', app: 'Spotify', title: 'Paper Lanterns', artist: 'The Invented Band', picture: null, playing: true, canPause: true, canSkip: true, canGoBack: true };
const moment = (act: Act): Moment => ({ act, at: 0.4, left: true, lasts: 5000, runs: 0 });

it('keeps a song through the gap before the next one', () => {
  const gap = afterLook(song, null, 0);
  expect(gap).toEqual({ song, missed: 1 });
  const next = { ...song, title: 'Static Garden' };
  expect(afterLook(gap.song, next, gap.missed)).toEqual({ song: next, missed: 0 });
});

it('takes the song away once the player has closed', () => {
  expect(afterLook(song, null, 1)).toEqual({ song: null, missed: 0 });
  expect(afterLook(null, null, 0)).toEqual({ song: null, missed: 0 });
});

it('names the player that did not listen, if it has a name', () => {
  expect(notListening(song)).toContain('Spotify didn’t respond');
  expect(notListening({ ...song, app: null })).toContain('The player didn’t respond');
});

it('has Nimbus dance to music instead of resting or sleeping', () => {
  for (const act of ['sleep', 'sit', 'peek', 'star', 'look'] as const) expect(toMusic(moment(act))).toMatchObject({ act: 'dance', at: 0.4 });
  for (const act of ['run', 'hop', 'wave'] as const) expect(toMusic(moment(act))).toEqual(moment(act));
  expect(toMusic(moment('wake')).act).toBe('hop');
  expect(toMusic({ ...moment('stand'), reaction: 'love' }).act).toBe('stand');
});
