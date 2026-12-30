import { expect, it } from 'vitest';
import type { Recap } from '../src/shared/home';
import { achievementsLine, againLine, busiestMonth, longestLine, missedLine, recapButton, recapTitle, sessionsLine, shareLine, stagesOf, storeName, totalLine } from '../src/renderer/lib/recap';

const game = (name: string, minutes: number) => ({ id: name, name, cover: null, hero: null, minutes, sessions: 2 });
const recap = (over: Partial<Recap> = {}): Recap => ({
  id: '2027-01',
  soFar: false,
  closes: '2027-02-03',
  minutes: 300,
  missedMinutes: 0,
  days: 4,
  gameCount: 2,
  games: [game('Thaw', 200), game('Diner', 100)],
  stores: [{ store: 'steam', minutes: 300 }],
  longest: { game: 'Thaw', minutes: 90, day: '2027-01-17' },
  busiestWeekday: 6,
  achievements: { count: 3, games: 1, rarest: { name: 'First Snow', game: 'Thaw', rarity: 4.04 } },
  months: [],
  ...over,
});

it('goes through the stages in the order the owner chose', () => {
  expect(stagesOf(recap())).toEqual(['start', 'total', 'games', 'top', 'stores', 'longest', 'achievements', 'summary']);
  expect(stagesOf(recap({ id: '2027', months: [100, 0, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0] }))).toContain('months');
});

it('leaves out stages with nothing to say', () => {
  expect(stagesOf(recap({ games: [game('Thaw', 300)], longest: null, achievements: null, months: [300, 0] }))).toEqual(['start', 'total', 'top', 'stores', 'summary']);
});

it('names months and years', () => {
  expect([recapTitle('2027-01'), recapTitle('2027'), recapButton('2027-01'), recapButton('2027')]).toEqual(['January 2027', '2027', 'January recap', '2027 recap']);
  expect(busiestMonth([5, 9, 9])).toBe(1);
});

it('says only what is known', () => {
  expect(totalLine(recap({ days: 1, gameCount: 1 }))).toBe('On 1 day, across 1 game.');
  expect(totalLine(recap({ days: 0 }))).toBe('Across 2 games.');
  expect(missedLine(recap())).toBeNull();
  expect(missedLine(recap({ missedMinutes: 80 }))).toContain('1 h 20 min');
  expect([sessionsLine(0), sessionsLine(1), storeName(null)]).toEqual(['', ' over 1 session', 'Not known']);
});

it('describes a share without saying too much', () => {
  expect(shareLine(300, 300)).toContain('only game');
  expect(shareLine(200, 300)).toContain('more than half');
  expect(shareLine(49, 100)).toContain('about half');
  expect(shareLine(1, 1000)).toContain('1%');
});

it('describes the longest session and the achievements', () => {
  expect(longestLine(recap())).toBe('Thaw, on Sunday 17 January. Sunday was your busiest day of the week too.');
  expect(longestLine(recap({ busiestWeekday: 2 }))).toContain('Your busiest day of the week was Wednesday.');
  expect(longestLine(recap({ busiestWeekday: null }))).toBe('Thaw, on Sunday 17 January.');
  expect(achievementsLine(recap())).toBe('In 1 game. The rarest was “First Snow” in Thaw, which 4% of players have.');
  expect(achievementsLine(recap({ achievements: { count: 1, games: 1, rarest: null } }))).toBe('In 1 game.');
});

it('says where to find it again', () => {
  expect(againLine(recap(), true)).toContain('until 3 February');
  expect(againLine(recap(), false)).toBe('You can open this again from your Library.');
});
