import { expect, it } from 'vitest';
import { byOwners, ownersOf, connectedPeople, playedAs, playingAs, progressIn, progressOf, switchLine } from '../src/renderer/lib/people';
import type { ConnectedAccount, LibraryGame, StoreAccount } from '../src/shared/home';

const person = (id: string, over: Partial<ConnectedAccount> = {}): ConnectedAccount => ({ id, name: id, picture: null, inUse: false, checkedAt: '2026-12-27T00:00:00Z', problem: null, ...over });
const steam = (...accounts: ConnectedAccount[]): StoreAccount => ({ store: 'steam', state: 'connected', checkedAt: null, problem: null, accounts, others: [] });
const game = (...owners: string[]) => ({ id: owners.join(), owners }) as LibraryGame;

const people = connectedPeople([steam(person('Main'), person('Alt', { inUse: true }))]);

it('names every connected account, even if there is only one', () => {
  expect(connectedPeople([steam(person('Main'))]).map(({ label }) => label)).toEqual(['Main']);
  expect(connectedPeople([{ store: 'steam', state: 'connected', checkedAt: null, problem: null }])).toEqual([]);
  expect(connectedPeople([steam(person('a', { name: null }), person('b'))]).map(({ label }) => label)).toEqual(['Steam account', 'b']);
});

it('finds who has a game, and the games someone has', () => {
  const games = [game('Main'), game('Main', 'Alt'), game()];
  expect(games.map((one) => ownersOf(one, people).map(({ id }) => id))).toEqual([['Main'], ['Main', 'Alt'], []]);
  expect(byOwners(games, ['Alt'])).toEqual([games[1]]);
  expect(byOwners(games, [])).toEqual(games);
});

it('says to switch only when the store is using an account without the game', () => {
  expect(switchLine(game('Main'), people)).toBe('This is on Main, but Steam is using Alt. If Steam asks you to buy it, switch account in Steam first.');
  for (const fine of [game('Alt'), game('Main', 'Alt'), game()]) expect(switchLine(fine, people)).toBeNull();
  // Steam may be using an account that isn't connected, or not say.
  expect(switchLine(game('Main'), connectedPeople([steam(person('Main'), person('Alt'))]))).toBeNull();
});

it('shows one account’s times when it is chosen, and the total otherwise', () => {
  const theirs = { id: 'Alt', minutesPlayed: 5, minutesTwoWeeks: 0, lastPlayed: null };
  const both = { ...game('Main', 'Alt'), minutesPlayed: 65, playedBy: [theirs] };
  expect(playedAs(both, 'Alt')).toMatchObject({ minutesPlayed: 5, minutesTwoWeeks: 0, lastPlayed: null });
  for (const account of [null, 'Someone else']) expect(playedAs(both, account)).toBe(both);
});

it('names the account Play will use only when it has the game and Steam starts it', () => {
  const from = (one: LibraryGame, ...installedFrom: LibraryGame['installedFrom']) => ({ ...one, installedFrom });
  expect(playingAs(from(game('Main', 'Alt'), 'steam', 'gog'), people)?.label).toBe('Alt');
  for (const other of [from(game('Main'), 'steam'), from(game('Main', 'Alt'), 'gog', 'steam'), from(game('Main', 'Alt'))]) expect(playingAs(other, people)).toBeNull();
});

it('shows the progress of the account the store is using until the owner chooses', () => {
  expect(progressOf(people, undefined)).toBe('Alt');
  expect(progressOf(people, 'Main')).toBe('Main');
  expect(progressOf(people, null)).toBeNull();
  // The choice may be from a game that someone else has.
  expect(progressOf(people, 'Someone else')).toBe('Alt');
  // One owner needs no choice, and the store may be using an account that isn't connected.
  expect(progressOf(people.slice(1), undefined)).toBeNull();
  expect(progressOf(connectedPeople([steam(person('Main'), person('Alt'))]), undefined)).toBeNull();
});

it('gives a game the times of whoever’s progress shows, and names them only when there is a choice', () => {
  const theirs = { id: 'Alt', minutesPlayed: 5, minutesTwoWeeks: 0, lastPlayed: null };
  const both = { ...game('Main', 'Alt'), minutesPlayed: 65, playedBy: [theirs] };
  expect(progressIn(both, people, undefined)).toMatchObject({ game: { minutesPlayed: 5 }, account: 'Alt', player: 'Alt' });
  expect(progressIn(both, people, null)).toEqual({ game: both, account: null, player: undefined });
  expect(progressIn(game('Main'), people, undefined)).toMatchObject({ account: null, player: undefined });
});
