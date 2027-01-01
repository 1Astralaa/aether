import { describe, expect, it } from 'vitest';
import { Library } from '../src/main/library';
import type { StoreAdapter } from '../src/main/stores/adapter';
import { byInstalled, byStores, foundLine, installSizeLine, limitLine, progressLine, searchGames, searchPage, sizeLine, sortGames } from '../src/renderer/lib/library';
import type { LibraryGame, StoreAccount } from '../src/shared/home';

const adapter = (over: Partial<StoreAdapter> = {}): StoreAdapter => ({
  id: 'steam',
  scan: async () => ({
    found: true,
    problems: [],
    games: [{ storeId: '7', name: 'Test game', kind: 'game', sizeBytes: 1, minutesPlayed: 90, minutesTwoWeeks: 30, lastPlayed: null, coverFile: '/pictures/cover.jpg', heroFile: null }],
  }),
  launchAddress: (id) => `steam://rungameid/${id}`,
  ...over,
});

describe('Library', () => {
  it('starts only games it has found', async () => {
    const opened: string[] = [];
    const library = new Library([adapter()], async (address) => void opened.push(address));
    await library.scan();
    expect((await library.play('steam:7')).ok).toBe(true);
    expect((await library.play('steam:8')).ok).toBe(false);
    expect((await library.play('https://example.com')).ok).toBe(false);
    expect(opened).toEqual(['steam://rungameid/7']);
  });
  it('says so when the store doesn’t open', async () => {
    const library = new Library([adapter()], async () => Promise.reject(new Error('no')));
    await library.scan();
    expect(await library.play('steam:7')).toEqual({ ok: false, message: expect.stringContaining('didn’t start') });
  });
  it('only hands out pictures it has found', async () => {
    const library = new Library([adapter()], async () => {});
    const { games } = await library.get();
    expect(library.artFile(games[0]!.cover!)).toBe('/pictures/cover.jpg');
    for (const bad of ['aether-art://steam/7/hero', 'aether-art://steam/8/cover', 'aether-art://steam/7/../../secrets', 'nonsense']) {
      expect(library.artFile(bad)).toBeNull();
    }
  });
  it('gives a game’s details only once a scan has found it, with pictures the page can ask for', async () => {
    const one = { id: 'a', name: 'A', description: '', hidden: false, unlocked: true, unlockedAt: null, progress: null, rarity: null, picture: 'a.jpg' };
    const library = new Library(
      [
        adapter({
          details: async () => ({ about: 'Made up', developers: [], achievements: [one], problem: null }),
          achievementPicture: (id, picture) => `/pictures/${id}/${picture}`,
        }),
      ],
      async () => {},
    );
    expect((await library.details('steam:7')).achievements).toBeNull();
    await library.scan();
    const { about, achievements } = await library.details('steam:7');
    expect(about).toBe('Made up');
    expect(library.artFile(achievements![0]!.picture!)).toBe('/pictures/7/a.jpg');
    expect(library.artFile('aether-art://steam/8/achievement/a.jpg')).toBeNull();
  });
  it('says so when a game’s details can’t be read', async () => {
    const library = new Library([adapter({ details: async () => Promise.reject(new Error('no')) })], async () => {});
    await library.scan();
    expect((await library.details('steam:7')).problem).toContain('couldn’t be read');
  });
  it('keeps working when one store fails', async () => {
    const broken = adapter({ id: 'gog', scan: async () => Promise.reject(new Error('no')) });
    const { games, problems } = await new Library([broken, adapter()], async () => {}).get();
    expect(games.map(({ id }) => id)).toEqual(['steam:7']);
    expect(problems).toEqual(['GOG couldn’t be checked. Try scanning again.']);
  });
});

const game = (id: string, over: Partial<LibraryGame> = {}): LibraryGame => ({
  id, name: id, kind: 'game', cover: null, hero: null, stores: ['steam'], installed: true, installedFrom: ['steam'], sizeBytes: null,
  minutesPlayed: null, minutesTwoWeeks: null, minutesThisWeek: null, lastPlayed: null, ...over,
});
const ids = (games: LibraryGame[]) => games.map(({ id }) => id);

describe('sorting and searching', () => {
  const games = [game('Game 10', { sizeBytes: 5 }), game('game 2', { sizeBytes: 9 }), game('Pokémon test', { lastPlayed: '2026-12-01T00:00:00Z' })];
  it('sorts each way, putting unknowns last', () => {
    expect(ids(sortGames(games, 'recent'))).toEqual(['Pokémon test', 'game 2', 'Game 10']);
    expect(ids(sortGames(games, 'name'))).toEqual(['game 2', 'Game 10', 'Pokémon test']);
    expect(ids(sortGames(games, 'size'))).toEqual(['game 2', 'Game 10', 'Pokémon test']);
    expect(ids(sortGames(games, 'reverse'))).toEqual(['Pokémon test', 'Game 10', 'game 2']);
    expect(ids(sortGames(games, 'smallest'))).toEqual(['Game 10', 'game 2', 'Pokémon test']);
  });
  it('sorts the least and longest ago first, with games there is no record of at the end', () => {
    const played = [
      game('unknown'),
      game('new', { minutesPlayed: 0 }),
      game('old', { minutesPlayed: 90, lastPlayed: '2025-01-01T00:00:00Z' }),
      game('latest', { minutesPlayed: 5, lastPlayed: '2026-12-01T00:00:00Z' }),
    ];
    expect(ids(sortGames(played, 'least'))).toEqual(['new', 'latest', 'old', 'unknown']);
    expect(ids(sortGames(played, 'oldest'))).toEqual(['old', 'latest', 'new', 'unknown']);
  });
  it('sorts the closest to 100% first, then finished games, then ones with no known achievements', () => {
    const all = ['finished', 'unknown', 'none yet', 'half, more left', 'half', 'nearly'].map((id) => game(id));
    const known: [string, number, number][] = [['finished', 9, 9], ['none yet', 0, 4], ['half, more left', 10, 20], ['half', 2, 4], ['nearly', 199, 200]];
    const progress = new Map(known.map(([gameId, unlocked, total]) => [gameId, { gameId, unlocked, total }]));
    expect(ids(sortGames(all, 'closest', progress))).toEqual(['nearly', 'half', 'half, more left', 'none yet', 'finished', 'unknown']);
    expect(ids(sortGames(all, 'closest'))).toEqual(ids(sortGames(all, 'name')));
  });
  it('says how far through a game is, without rounding up to 100%', () => {
    expect(progressLine({ gameId: 'a', unlocked: 199, total: 200 })).toBe('99%, 199 of 200 unlocked');
    expect(progressLine({ gameId: 'a', unlocked: 1, total: 1 })).toBe('100%, 1 of 1 unlocked');
  });
  it('searches by words in any order, without accents or capitals', () => {
    expect(ids(searchGames(games, 'TEST pokemon'))).toEqual(['Pokémon test']);
    expect(searchGames(games, '  ')).toHaveLength(3);
    expect(searchGames(games, 'nothing')).toEqual([]);
  });
});

describe('the search bar', () => {
  it('opens the page with the results', () => {
    expect(searchPage('ha', 'wishlist', false)).toBe('library');
    expect(searchPage('ha', 'library', true)).toBe('library');
    expect(searchPage('ha', 'store', true)).toBe('store');
    expect(searchPage('ha', 'library', false)).toBeNull();
    expect(searchPage('ha', 'store', false)).toBeNull();
  });

  it('stays on the page when a search is cleared', () => {
    for (const page of ['home', 'library', 'store', 'wishlist', 'downloads', 'settings'] as const) {
      for (const deeper of [false, true]) expect(searchPage('', page, deeper)).toBeNull();
    }
    expect(searchPage('  ', 'wishlist', false)).toBeNull();
  });
});

describe('filtering by store', () => {
  const games = [
    game('steam only'),
    game('both', { stores: ['steam', 'epic'], installedFrom: ['epic'] }),
    game('gog only', { stores: ['gog'], installed: false, installedFrom: [] }),
  ];
  it('shows every game when no store is chosen', () => {
    expect(byStores(games, [])).toEqual(games);
  });
  it('shows a game owned from two stores under each, but only once', () => {
    expect(ids(byStores(games, ['steam']))).toEqual(['steam only', 'both']);
    expect(ids(byStores(games, ['epic']))).toEqual(['both']);
    expect(ids(byStores(games, ['steam', 'epic']))).toEqual(['steam only', 'both']);
    expect(byStores(games, ['xbox'])).toEqual([]);
  });
  it('combines with the installed filter', () => {
    expect(ids(byInstalled(byStores(games, ['epic', 'gog']), 'yes'))).toEqual(['both']);
    expect(ids(byInstalled(byStores(games, ['epic', 'gog']), 'no'))).toEqual(['gog only']);
  });
  it('says when a store can only show part of what is owned', () => {
    const account = (store: StoreAccount['store'], state: StoreAccount['state']): StoreAccount => ({ store, state, checkedAt: null, problem: null });
    const accounts = [account('steam', 'connected'), account('epic', 'unavailable'), account('gog', 'unavailable')];
    expect(limitLine([], accounts)).toBeNull();
    expect(limitLine(['steam'], accounts)).toBeNull();
    expect(limitLine(['steam', 'epic', 'gog'], accounts)).toBe('From Epic and GOG, Aether can only show games installed on this PC.');
    expect(limitLine(['epic', 'gog'], accounts, ['epic'])).toBe('From GOG, Aether can only show games installed on this PC.');
    expect(limitLine(['epic'], accounts, ['epic'])).toBeNull();
    expect(limitLine(['steam'], [account('steam', 'ready')])).toBe('From Steam, Aether can only show games installed on this PC. Connect Steam in Settings to see the rest.');
    expect(limitLine(['steam'], [account('steam', 'hidden')])).toBe('Steam is disconnected, so its games are hidden.');
  });
});

describe('wording', () => {
  it('writes sizes as Windows does', () => {
    expect([null, 100, 5 * 1024 ** 2, 38.2 * 1024 ** 3].map(sizeLine)).toEqual(['Not known', 'Under 1 MB', '5 MB', '38.2 GB']);
  });
  it('says what was found', () => {
    const scan = { games: [game('a'), game('b', { kind: 'app' })], storesChecked: ['steam' as const], storesFound: ['steam' as const], storesHidden: [], problems: [], scannedAt: '' };
    expect(foundLine(scan)).toBe('1 game and 1 app from Steam');
    expect(foundLine({ ...scan, games: [...scan.games, game('c', { installed: false })] })).toBe('1 game and 1 app from Steam');
    expect(foundLine({ ...scan, storesHidden: ['steam'] })).toBe('Steam is disconnected, so its games are hidden');
    expect(foundLine({ ...scan, games: [], storesFound: [] })).toBe('No stores were found on this PC');
  });
});

it('says how big a game would be before it is installed', () => {
  const bytes = 2.1 * 1024 ** 3;
  expect(installSizeLine({ bytes, downloadBytes: 1024 ** 3 }, 'Steam')).toBe('About 2.1 GB once installed, from a 1.0 GB download');
  expect(installSizeLine({ bytes, downloadBytes: null }, 'Steam')).toBe('About 2.1 GB once installed');
  expect(installSizeLine(null, 'Steam')).toBe('Not known yet. Steam shows it before it installs.');
});
