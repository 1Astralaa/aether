import { POPUP_TIME } from './popup';

/** Samples a second. The engine expects this. */
export const RATE = 44100;
/** The same as the sounds that come with Aether, over their loudest moment. The engine turns it down to the volume in Settings. */
export const LOUDNESS = 0.07;
/** Louder than the ones that come with Aether, but not enough to make anyone jump. */
export const PEAK = 0.75;
const LONGEST = (POPUP_TIME / 1000) * RATE;
const MOMENT = RATE / 5;
const FADE = RATE / 2;
const BIGGEST_FILE = 50 * 1024 * 1024;

export type ReadSound = { name: string; samples: string } | { problem: string };

/** Turns the owner's own file into plain samples, which is all that Windows can play from memory. The file is only read. */
export async function readSound(file: File): Promise<ReadSound> {
  if (file.size > BIGGEST_FILE) return { problem: 'That file is over 50 MB. Choose a shorter sound.' };
  let sound: AudioBuffer;
  try {
    sound = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    return { problem: `Aether couldn’t play ${file.name}. Choose an MP3, WAV, OGG, FLAC or M4A file.` };
  }
  const left = sound.getChannelData(0);
  const samples = toSamples(left, sound.numberOfChannels > 1 ? sound.getChannelData(1) : left);
  if (!samples) return { problem: `${file.name} is silent. Choose a different file.` };
  return { name: file.name.replace(/\.\w+$/, ''), samples: toBase64(samples) };
}

/** 16-bit stereo, without the silence before it, as long as a pop-up at most, and about as loud as Aether's own. Null if it is silent. */
export function toSamples(left: Float32Array, right: Float32Array): Uint8Array | null {
  const level = (at: number) => Math.max(Math.abs(left[at]!), Math.abs(right[at]!));
  let loudest = 0;
  for (let at = 0; at < left.length; at++) loudest = Math.max(loudest, level(at));
  if (loudest < 0.0001) return null;
  let start = 0;
  while (level(start) < loudest / 100) start++;
  const length = Math.min(left.length - start, LONGEST);
  const cut = left.length - start > LONGEST;

  let peak = 0;
  let power = 0;
  let most = 0;
  const powerAt = (at: number) => (left[at]! ** 2 + right[at]! ** 2) / 2;
  for (let at = start; at < start + length; at++) {
    peak = Math.max(peak, level(at));
    power += powerAt(at) - (at - start >= MOMENT ? powerAt(at - MOMENT) : 0);
    most = Math.max(most, power);
  }
  const volume = Math.min(LOUDNESS / Math.sqrt(most / MOMENT), PEAK / peak);

  const samples = new DataView(new ArrayBuffer(length * 4));
  for (let at = 0; at < length; at++) {
    const fade = cut ? Math.min(1, (length - at) / FADE) : 1;
    [left, right].forEach((side, index) => samples.setInt16(at * 4 + index * 2, Math.round(side[start + at]! * volume * fade * 32767), true));
  }
  return new Uint8Array(samples.buffer);
}

export function toBase64(bytes: Uint8Array): string {
  let text = '';
  // A few at a time, because a function can only be given so many values.
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}
