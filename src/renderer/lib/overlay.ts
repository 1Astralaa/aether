import { duration } from './home';

/** Such as "Playing for 1 h 12 min", from when the game opened. Null if that isn't known, or the clock has changed since. */
export function playingFor(since: string | null, now: Date): string | null {
  const minutes = since === null ? NaN : Math.floor((now.getTime() - Date.parse(since)) / 60_000);
  if (!(minutes >= 0)) return null;
  return minutes < 1 ? 'Just started' : `Playing for ${duration(minutes)}`;
}

/** Such as "Sunday 27 December". */
export const today = (now: Date) => now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
