import { expect, it } from 'vitest';
import { LOUDNESS, PEAK, RATE, toSamples } from '../src/renderer/lib/sound';

const tone = (seconds: number, volume: number) => Float32Array.from({ length: seconds * RATE }, (_, at) => volume * Math.sin((2 * Math.PI * 440 * at) / RATE));
const read = (samples: Uint8Array | null) => Array.from(new Int16Array(samples!.buffer), (sample) => sample / 32767);
const loudness = (samples: number[]) => Math.sqrt(samples.reduce((sum, sample) => sum + sample ** 2, 0) / samples.length);

it('makes loud and quiet files about as loud as Aether’s own sounds', () => {
  for (const volume of [1, 0.01]) {
    const sound = tone(1, volume);
    expect(loudness(read(toSamples(sound, sound)))).toBeCloseTo(LOUDNESS, 3);
  }
});

it('doesn’t make a short click loud enough to startle anyone', () => {
  const click = new Float32Array(RATE);
  click[0] = 0.5;
  expect(Math.max(...read(toSamples(click, click)))).toBeCloseTo(PEAK, 3);
});

it('leaves out silence before the sound, and keeps left and right apart', () => {
  const left = new Float32Array(RATE);
  left.fill(0.5, RATE / 2);
  const samples = read(toSamples(left, new Float32Array(RATE)));
  expect(samples).toHaveLength(RATE);
  expect(samples[0]).toBeGreaterThan(0);
  expect(samples[1]).toBe(0);
});

it('fades out a long file when the pop-up goes', () => {
  const song = tone(20, 0.5);
  const samples = read(toSamples(song, song));
  expect(samples).toHaveLength(6 * RATE * 2);
  expect(loudness(samples.slice(-400))).toBeLessThan(0.001);
});

it('turns down a silent or empty file', () => {
  for (const length of [0, RATE]) expect(toSamples(new Float32Array(length), new Float32Array(length))).toBeNull();
});
