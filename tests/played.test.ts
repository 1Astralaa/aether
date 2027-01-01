import { expect, it } from 'vitest';
import type { Achievement, JustPlayed } from '../src/shared/home';
import { greetingAfter, isMarathon, samePlay, unlockedLine } from '../src/renderer/lib/played';

const one = (id: string): Achievement => ({ id, name: id, description: '', hidden: false, unlocked: true, unlockedAt: '2026-12-31T19:30:00.000Z', progress: null, rarity: null, picture: null });
const played = (more: Partial<JustPlayed> = {}): JustPlayed => ({ game: 'steam:1', store: 'steam', started: '2026-12-31T19:00:00.000Z', ended: '2026-12-31T20:00:00.000Z', minutes: 60, achievements: [], problem: '', ...more });

it('says how many achievements were unlocked', () => {
  expect(unlockedLine(played({ achievements: [one('a')] }))).toBe('1 achievement unlocked');
  expect(unlockedLine(played({ achievements: [one('a'), one('b')] }))).toBe('2 achievements unlocked');
  expect(unlockedLine(played())).toBe('No new achievements this time.');
});

it('tells a game with none from one Aether can’t read', () => {
  expect(unlockedLine(played({ achievements: null }))).toBe('');
  expect(unlockedLine(played({ achievements: null, problem: 'Aether can’t read achievements from Epic.' }))).toBe('Aether can’t read achievements from Epic.');
});

it('knows when an answer is about a card that was already closed', () => {
  expect(samePlay(played(), played({ achievements: [one('a')] }))).toBe(true);
  expect(samePlay(played(), played({ ended: '2026-12-31T21:00:00.000Z' }))).toBe(false);
  expect(samePlay(played(), null)).toBe(false);
});

it('calls three hours in one go a marathon, and has Nimbus say so', () => {
  expect([179, 180].map((minutes) => isMarathon(played({ minutes })))).toEqual([false, true]);
  expect(greetingAfter(played({ minutes: 312, achievements: [one('a')] }))).toEqual({ act: 'star', says: 'What a marathon! 5 hours in one go.' });
  expect(greetingAfter(played({ achievements: [one('a')] })).act).toBe('dance');
  expect(greetingAfter(played({ achievements: null })).says).toBe('Welcome back!');
});
