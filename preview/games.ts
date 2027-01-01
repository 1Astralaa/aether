// Invented games from the design concept. Only the preview uses this file: it is never part of the app.
import type { Achievement, Badges, GameDetails, GameNews, HomeData, LibraryGame, OwnFile, PlayDays, PlayYear, FreeGame, ReducedGame, StoreGame, StoreId, PostPage, GuideList, GuidePage, PostPart, ProfileAchievement, ProfileAchievements, Room, TrophyStart, StoreMaker, StoreNews, StorePage, Week, StorePerson, Recap, Recaps, Wish, WishAlert, NimbusItem, Stardust } from '../src/shared/home';
import covers from './covers.json';

const cover = (id: keyof typeof covers) => `data:image/svg+xml,${encodeURIComponent(covers[id])}`;

/** Midday, this many days before today. */
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(12, 50, 0, 0);
  return date.toISOString();
};

const face = (back: string, front: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${back}" d="M0 0h32v32H0z"/><circle cx="16" cy="13" r="6" fill="${front}"/><path fill="${front}" d="M4 32a12 11 0 0 1 24 0z"/></svg>`)}`;

/** Two invented Steam accounts. */
export const examplePeople: StorePerson[] = [
  { id: 'main', name: 'Marlowe', picture: face('#3b5b8c', '#e8d9b5'), inUse: true },
  { id: 'alt', name: 'Marlowe Two', picture: face('#8c4a3b', '#f3e3d3'), inUse: false },
];
/** The ones they both have, or only the second has. */
const ON_BOTH = ['saltwind', 'copper'];
const ON_ALT = ['rook', 'kite'];

/** How many days ago each new one was bought. */
const NEW: Partial<Record<keyof typeof covers, number>> = { comet: 2, diner: 6, ninefold: 11 };

const owned = (
  id: keyof typeof covers,
  name: string,
  stores: StoreId[],
  hours: number,
  lastDaysAgo: number | null,
  minutesThisWeek = 0,
  installed = true,
): LibraryGame => ({
  // Two thirds on the first account and the rest on the second, where both have it.
  playedBy: ON_BOTH.includes(id)
    ? [
        { id: 'main', minutesPlayed: hours * 40, minutesTwoWeeks: minutesThisWeek, lastPlayed: lastDaysAgo === null ? null : daysAgo(lastDaysAgo) },
        { id: 'alt', minutesPlayed: hours * 20, minutesTwoWeeks: minutesThisWeek * 0.4, lastPlayed: lastDaysAgo === null ? null : daysAgo(lastDaysAgo + 3) },
      ]
    : [],
  id,
  name,
  kind: 'game',
  cover: cover(id),
  hero: null,
  stores,
  installed,
  installedFrom: installed ? stores : [],
  uninstallFrom: installed ? stores : [],
  added: NEW[id] === undefined ? null : daysAgo(NEW[id]),
  owners: !stores.includes('steam') ? [] : ON_BOTH.includes(id) ? ['main', 'alt'] : ON_ALT.includes(id) ? ['alt'] : ['main'],
  sizeBytes: (3 + name.length * 2.3) * 1024 ** 3,
  minutesPlayed: hours * 60,
  minutesTimed: 0,
  timedStores: [],
  minutesTwoWeeks: lastDaysAgo !== null && lastDaysAgo < 14 ? minutesThisWeek * 1.4 : 0,
  minutesThisWeek,
  lastPlayed: lastDaysAgo === null ? null : daysAgo(lastDaysAgo),
  lastSession: lastDaysAgo === null ? null : { ended: daysAgo(lastDaysAgo), minutes: 47 + hours },
});

const forSale = (id: keyof typeof covers, name: string, prices: Partial<Record<StoreId, number>>, tags: string[], ownedOn: StoreId[] = []): StoreGame => ({
  id,
  name,
  cover: cover(id),
  ownedOn,
  tags,
  prices: Object.entries(prices).map(([store, pence]) => ({ store: store as StoreId, pence })),
});

/** One whose stores don't all give a total. `minutes` is what Aether timed. */
const timed = (game: LibraryGame, minutes: number): LibraryGame => {
  const timedStores = game.stores.filter((id) => id !== 'steam');
  const total = game.stores.includes('steam') ? game.minutesPlayed! + minutes : minutes || null;
  return { ...game, timedStores, minutesTimed: minutes, minutesPlayed: total, minutesTwoWeeks: total === null ? null : game.minutesTwoWeeks };
};

/** One the owner added, such as from itch.io. */
export const added = (id: string, own: OwnFile, minutes = 0, lastDaysAgo: number | null = null): LibraryGame => ({
  id,
  name: own.name,
  kind: own.kind,
  cover: own.cover,
  hero: null,
  stores: ['own'],
  installed: true,
  installedFrom: ['own'],
  owners: [],
  playedBy: [],
  sizeBytes: null,
  minutesPlayed: minutes || null,
  minutesTimed: minutes,
  timedStores: ['own'],
  minutesTwoWeeks: minutes || null,
  minutesThisWeek: null,
  lastPlayed: lastDaysAgo === null ? null : daysAgo(lastDaysAgo),
  lastSession: null,
  own,
});

export const exampleHome: HomeData = {
  library: [
    timed(owned('saltwind', 'Saltwind', ['steam', 'gog'], 41, 1, 440), 90),
    timed(owned('diner', 'Low Orbit Diner', ['epic'], 12, 4, 145), 385),
    timed(owned('thaw', 'The Long Thaw', ['steam', 'epic'], 63, 10), 0),
    timed(owned('marrow', 'Marrow Keep', ['gog'], 8, 22), 150),
    timed(owned('comet', 'Paper Comet', ['xbox'], 5, 26), 65),
    owned('rook', 'Rook & Ember', ['steam'], 27, 34),
    owned('ninefold', 'Ninefold', ['steam'], 0, null, 0, false),
    owned('copper', 'Copperline', ['steam'], 19, 61, 0, false),
    timed(owned('hollow', 'Hollow Season', ['xbox'], 0, null, 0, false), 0),
    { ...timed(owned('nightbus', 'Nightbus', ['epic', 'riot'], 2, 3), 120), installedFrom: ['riot'] },
    owned('kite', 'Kite District', ['steam'], 34, 120, 0, false),
    { ...owned('comet', 'Paper Comet: Complete Edition', ['steam'], 11, 40), id: 'comet-complete' },
    timed(owned('under', 'Undergrove', ['xbox'], 16, 150, 0, false), 0),
    { ...owned('kite', 'Sketchbench', ['steam'], 44, 2, 130), id: 'sketchbench', kind: 'app', cover: null, owners: ['main', 'alt'], playedBy: [{ id: 'main', minutesPlayed: 30 * 60, minutesTwoWeeks: 100, lastPlayed: daysAgo(2) }, { id: 'alt', minutesPlayed: 14 * 60, minutesTwoWeeks: 82, lastPlayed: daysAgo(6) }] },
  ],
  store: {
    checkedAt: daysAgo(0),
    more: [],
    games: [
      forSale('glass', 'Glasshouse Protocol', { steam: 2499, epic: 2499, gog: 2124, xbox: 2499 }, ['singleplayer', 'simulation', 'farming', 'story-rich', 'sci-fi']),
      forSale('mire', 'Mire', { steam: 1749, epic: 1311, gog: 1749 }, ['singleplayer', 'rpg', 'roguelike', 'horror', 'fantasy']),
      forSale('harbour', 'Harbour Nine', { steam: 3350, epic: 3350, xbox: 2999 }, ['singleplayer', 'strategy', 'city-builder', 'historical']),
      forSale('monsoon', 'Arcade Monsoon', { steam: 850, epic: 680, gog: 850 }, ['multiplayer', 'co-op', 'action', 'fps', 'roguelike']),
      forSale('ferrous', 'Little Ferrous', { epic: 0, steam: 1199, gog: 1139, xbox: 1199 }, ['singleplayer', 'puzzle', 'platformer', 'cosy']),
      forSale('copper', 'Copperline', { gog: 1599 }, ['singleplayer', 'multiplayer', 'strategy', 'turn-based'], ['steam']),
    ],
  },
};

/** Epic is left out, because Aether can't check the prices of games it sells. */
const wish = (id: number, game: string, alert: WishAlert, addedPence: number, now: Partial<Record<StoreId, [pence: number, was?: number]>>, isNew = false): Wish => {
  const { name, cover, ownedOn } = exampleHome.store!.games.find((one) => one.id === game)!;
  const prices = Object.entries(now).map(([store, [pence, was = null]]) => ({ store: store as StoreId, pence, was }));
  return { id, game, name, cover, ownedOn, alert, addedPence, isNew, prices: prices.toSorted((a, b) => a.pence - b.pence) };
};

export const exampleWishes: Wish[] = [
  wish(5, 'glass', { kind: 'price', pence: 1500 }, 2124, { gog: [2124], steam: [2499], xbox: [2499] }),
  wish(4, 'mire', { kind: 'price', pence: 1400 }, 1749, { steam: [1311, 1749], gog: [1749] }, true),
  { id: 3, game: null, name: 'Tin Lantern', cover: null, prices: [], ownedOn: [], alert: { kind: 'drop' }, addedPence: 1299, isNew: false },
  wish(2, 'monsoon', { kind: 'drop' }, 850, { gog: [680, 850], steam: [850] }, true),
  wish(1, 'copper', { kind: 'drop' }, 1599, { gog: [1599] }),
];

/** Epic changes its free game at 16:00 in London. */
const tomorrowAtFour = () => {
  const date = new Date();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 16).toISOString();
};

export const exampleFree: FreeGame[] = [{ game: 'ferrous', name: 'Little Ferrous', cover: exampleHome.store!.games.find(({ id }) => id === 'ferrous')!.cover, ends: tomorrowAtFour(), ownedOn: [], isNew: true }];

type Extra = Partial<Pick<Achievement, 'hidden' | 'progress'>> & { daysAgo?: number };

const achievement = (name: string, description: string, rarity: number, { daysAgo: days, hidden = false, progress = null }: Extra = {}): Achievement => ({
  id: name,
  name,
  description,
  hidden,
  unlocked: days !== undefined,
  unlockedAt: days === undefined ? null : daysAgo(days),
  progress,
  rarity,
  picture: null,
});

const saltwind = [
  achievement('Cast Off', 'Leave harbour for the first time', 94, { daysAgo: 52 }),
  achievement('Dead Reckoning', 'Reach an island without opening the map', 41, { daysAgo: 38 }),
  achievement('Storm Reader', 'Sail out of a storm with full sails', 28, { daysAgo: 18 }),
  achievement('Every Bell', 'Ring the bell at every harbour', 12, { progress: { done: 17, total: 24 } }),
  achievement('Old Salt', 'Sail 1,000 nautical miles', 19, { daysAgo: 1 }),
  achievement('Lights Out', 'Finish the story without lighting a lantern', 3, { hidden: true }),
  achievement('All Hands', 'Crew a ship with three friends', 37, { daysAgo: 5 }),
  achievement('Man Overboard', 'Rescue a friend from the water', 33, { daysAgo: 4 }),
  achievement('Mutiny', 'Vote out a captain and win the race anyway', 9),
  achievement('Fishmonger', 'Sell 500 fish', 22, { progress: { done: 460, total: 500 } }),
  achievement('Icebreaker', 'Reach the northern passage', 15, { daysAgo: 1 }),
  achievement('Long Way Round', 'Circle the whole map in one voyage', 0.6),
];

const inProfile = (gameId: string, game: string, { id, name, description, unlockedAt, rarity, picture }: Achievement): ProfileAchievement => ({ gameId, game, id, name, description, unlockedAt, rarity, picture });
const inOthers = [
  inProfile('thaw', 'The Long Thaw', achievement('First Snow', 'Wake up before the village does', 4, { daysAgo: 10 })),
  inProfile('rook', 'Rook & Ember', achievement('Checkmate', 'Win without losing a card', 1.8, { daysAgo: 36 })),
  inProfile('kite', 'Kite District', achievement('Tail Wind', 'Cross the city without landing', 7, { daysAgo: 122 })),
];
const inSaltwind = saltwind.filter(({ unlocked }) => unlocked).map((one) => inProfile('saltwind', 'Saltwind', one));

export const exampleProfileAchievements: ProfileAchievements = {
  unlocked: 143,
  total: 318,
  games: 5,
  finished: ['rook', 'comet-complete', 'kite'],
  trophies: ['rook', 'comet-complete', 'copper', 'kite'],
  latest: [...inSaltwind, ...inOthers].toSorted((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!)).slice(0, 6),
  rarest: [...inSaltwind, ...inOthers].toSorted((a, b) => a.rarity! - b.rarity!).slice(0, 6),
  first: '2019-05-18T19:20:00.000Z',
};

const trophy = (gameId: string, days: number, achievements: number, added = 0) => ({ gameId, finished: daysAgo(days), achievements, added });
/** Copperline has been given more achievements since it was finished. */
export const exampleRoom: Room = {
  trophies: [trophy('rook', 36, 24), trophy('comet-complete', 41, 12), trophy('copper', 64, 31, 5), trophy('kite', 122, 58)],
  started: [
    { gameId: 'thaw', unlocked: 44, total: 48 },
    { gameId: 'saltwind', unlocked: inSaltwind.length, total: saltwind.length },
  ],
  unlocked: [
    ...inSaltwind,
    ...inOthers,
    inProfile('copper', 'Copperline', achievement('Right on Time', 'Run every line for a day without a delay', 3.2, { daysAgo: 64 })),
    inProfile('comet-complete', 'Paper Comet: Complete Edition', achievement('Origami', 'Fold every star', 6.1, { daysAgo: 41 })),
    inProfile('kite', 'Kite District', achievement('No Strings', 'Win a race with a broken line', 0.4, { daysAgo: 130 })),
  ],
  shown: null,
};

/** The finished ones, the started ones and one not started. Nothing is known about the others. */
export const exampleProgress: TrophyStart[] = [
  ...exampleRoom.trophies.map(({ gameId, achievements, added }) => ({ gameId, unlocked: achievements, total: achievements + added })),
  ...exampleRoom.started,
  { gameId: 'ninefold', unlocked: 0, total: 30 },
];

/** Nightbus has none, as when no store has said. */
export const exampleTags: Record<string, string[]> = {
  saltwind: ['singleplayer', 'multiplayer', 'co-op', 'adventure', 'open-world'],
  diner: ['singleplayer', 'co-op', 'simulation', 'cosy', 'sci-fi', 'space'],
  thaw: ['singleplayer', 'rpg', 'story-rich', 'open-world', 'survival'],
  marrow: ['singleplayer', 'action', 'rpg', 'roguelike', 'fantasy'],
  comet: ['singleplayer', 'puzzle', 'platformer', 'cosy', 'space'],
  rook: ['singleplayer', 'multiplayer', 'strategy', 'turn-based', 'fantasy'],
  ninefold: ['singleplayer', 'puzzle', 'roguelike', 'card-game', 'turn-based'],
  copper: ['singleplayer', 'multiplayer', 'strategy', 'turn-based'],
  hollow: ['singleplayer', 'adventure', 'horror', 'story-rich', 'open-world'],
  kite: ['multiplayer', 'co-op', 'racing', 'action'],
  under: ['singleplayer', 'co-op', 'survival', 'crafting', 'open-world', 'fantasy'],
};

/** Three kinds of page: one game with achievements, games with none, and apps. */
export const exampleDetails = (id: string, account: string | null): GameDetails => ({
  about:
    id === 'sketchbench'
      ? 'Draw, paint and lay out pages in one quiet window.'
      : id === 'saltwind'
        ? 'Take a small boat between far-off islands, alone or with a crew, and learn to read the wind.'
        : null,
  developers: id === 'sketchbench' ? ['Plain Paper'] : (MADE_BY[id]?.slice(0, 1) ?? []),
  publishers: MADE_BY[id]?.slice(1) ?? [],
  achievements: id === 'thaw' ? thaw : id !== 'saltwind' ? [] : account === 'alt' ? saltwind.map((one, i) => (i % 3 ? { ...one, unlocked: false, unlockedAt: null } : one)) : saltwind,
  achievementsOf: account,
  // Only Steam's games can be shown without being installed. One has no size, as when Steam hasn't saved it yet.
  installSize: id === 'copper' ? null : { bytes: 24.3 * 1024 ** 3, downloadBytes: 15.8 * 1024 ** 3 },
  tags: exampleTags[id] ?? [],
  problem: null,
});

/** Who made each game for sale, then who publishes it. */
const MADE_BY: Record<string, [string, string]> = {
  glass: ['Pale Fern', 'Pale Fern'],
  mire: ['Pale Fern', 'Long Lane Games'],
  harbour: ['Low Tide Works', 'Long Lane Games'],
  monsoon: ['Two Umbrellas', 'Pale Fern'],
  ferrous: ['Two Umbrellas', 'Long Lane Games'],
  copper: ['Low Tide Works', 'Low Tide Works'],
  saltwind: ['Tern & Tide', 'Pale Fern'],
};

/** Enough to match `exampleProgress`. */
const thaw = Array.from({ length: 48 }, (_, i) => ({ ...saltwind[i % saltwind.length]!, id: `thaw-${i}`, unlocked: i < 44, unlockedAt: i < 44 ? '2026-12-20T19:30:00Z' : null }));

/** For the Library's headings. The rest aren't known, as when no store has said. */
export const exampleMakers: Record<string, string> = { saltwind: 'Tern & Tide', kite: 'Tern & Tide', comet: 'Pale Fern', ninefold: 'Pale Fern', thaw: 'Pale Fern', marrow: 'Two Umbrellas', rook: 'Low Tide Works', copper: 'Low Tide Works', diner: 'Long Lane Games' };

export const exampleMaker = (name: string): StoreMaker => {
  const games = exampleHome.store!.games.map(({ id }) => id).filter((id) => MADE_BY[id]);
  const developed = games.filter((id) => MADE_BY[id]![0] === name);
  return {
    description: name === 'Pale Fern' ? 'Two people and a greenhouse, making quiet games about growing things.' : null,
    picture: name === 'Pale Fern' ? face('#2f5d46', '#dfe9cf') : null,
    developed,
    published: games.filter((id) => MADE_BY[id]![1] === name && !developed.includes(id)),
  };
};

export const exampleStorePage = (id: string): StorePage => {
  const said = id === 'glass';
  return {
    from: said ? 'steam' : null,
    description: said
      ? 'Grow rare plants in a sealed glasshouse while the city outside goes quiet. Every plant changes the air, and every change has a cost.\n\nWhat you do\n• Breed over 200 invented plants\n• Repair the glasshouse by hand\n• Decide who you let in'
      : null,
    developers: MADE_BY[id]?.slice(0, 1) ?? [],
    publishers: MADE_BY[id]?.slice(1) ?? [],
    released: said ? '2026-03-12T00:00:00.000Z' : null,
    reviews: said ? { percent: 91, count: 2480 } : null,
    hero: null,
    screenshots: said ? [cover('glass'), cover('mire'), cover('harbour')] : [],
    problem: said ? null : 'This is a preview, so only Glasshouse Protocol has a description.',
  };
};

const inDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(18, 0, 0, 0);
  return date.toISOString();
};

const reduced = (id: keyof typeof covers, name: string, was: number, percent: number, days: number | null): ReducedGame => ({
  id,
  name,
  cover: cover(id),
  pence: Math.round((was * (100 - percent)) / 100),
  was,
  ends: days === null ? null : inDays(days),
});

const sale = (store: StoreId, name: string | null, count: number | null, games: ReducedGame[]): StoreNews => ({
  store,
  checkedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  name,
  banner: null,
  count,
  games,
  failed: false,
});

/** Invented sales. The names, dates and prices aren't real. */
export const exampleNews: StoreNews[] = [
  sale('steam', 'Steam Example Sale', 1234, [
    reduced('ninefold', 'Ninefold', 1999, 50, 9),
    reduced('kite', 'Kite District', 2499, 35, 9),
    reduced('rook', 'Rook & Ember', 1499, 70, 9),
    reduced('copper', 'Copperline', 3499, 25, 9),
    reduced('saltwind', 'Saltwind', 2999, 60, 9),
    reduced('thaw', 'The Long Thaw', 1799, 40, 9),
  ]),
  sale('epic', 'Example Sale', null, [
    reduced('diner', 'Low Orbit Diner', 1299, 30, 12),
    reduced('nightbus', 'Nightbus', 899, 75, 12),
    reduced('thaw', 'The Long Thaw', 1799, 45, 0),
  ]),
  sale('gog', null, 567, [
    reduced('marrow', 'Marrow Keep', 1599, 80, null),
    reduced('saltwind', 'Saltwind', 2999, 65, null),
    reduced('kite', 'Kite District', 2499, 30, null),
  ]),
  sale('xbox', null, null, [reduced('hollow', 'Hollow Season', 4499, 33, 12), reduced('comet', 'Paper Comet', 999, 20, 12)]),
];

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** Invented posts. The games and everything in them are made up. */
export const exampleGameNews: GameNews = {
  checkedAt: hoursAgo(0.2),
  failed: false,
  posts: [
    { id: '1', gameId: 'saltwind', title: 'Update 1.4: Northern Waters', summary: 'Sail into the ice with a new sea to chart, two new ships and a calmer way to handle storms.', kind: 'update', video: true, picture: null, at: hoursAgo(5) },
    { id: '2', gameId: 'ninefold', title: 'Watch the Second Season trailer', summary: 'Nine new rooms, one very long corridor and a first look at the Archivist.', kind: 'news', video: true, picture: null, at: hoursAgo(28) },
    { id: '3', gameId: 'copper', title: 'Patch notes 2.0.3', summary: 'Trains no longer wait for passengers who have already left. Fixed a crash when a line had no stations.', kind: 'update', video: false, picture: null, at: hoursAgo(52) },
    { id: '4', gameId: 'thaw', title: 'Developer notes: how we draw snow', summary: 'Our lead artist explains why there are eleven kinds of white in the game, and which one took a year.', kind: 'news', video: false, picture: null, at: hoursAgo(98) },
    { id: '5', gameId: 'rook', title: 'Patch 1.12', summary: 'Balance changes for three cards, clearer text and a faster start.', kind: 'update', video: false, picture: null, at: hoursAgo(300) },
  ],
};

/** An invented post with one of everything. */
export const exampleGuides: GuideList = {
  problem: null,
  connect: false,
  guides: [
    { id: '1', title: 'Every harbour, and what each one sells', summary: 'All 31 harbours in the order you’re likely to reach them, with prices for rope, tea and charts.', author: 'Wren', picture: cover('saltwind'), liked: 97, updated: '2026-12-18T12:00:00.000Z' },
    { id: '2', title: '100% achievements without starting again', summary: 'Three of them can be missed. This says when, so that you only need one voyage.', author: 'tidewright', picture: cover('comet'), liked: 94, updated: '2026-11-02T12:00:00.000Z' },
    { id: '3', title: 'Sailing into the wind, explained with drawings', summary: 'Why your boat stops, and the two ropes that fix it.', author: 'Old Marrow', picture: cover('thaw'), liked: 91, updated: '2025-08-14T12:00:00.000Z' },
    { id: '4', title: 'Gull songs', summary: 'What each call means.', author: null, picture: null, liked: null, updated: '2026-12-30T12:00:00.000Z' },
  ],
};

const words = (text: string): PostPart => ({ kind: 'text', text });

export const exampleGuide: GuidePage = {
  problem: null,
  leftOut: true,
  sections: [
    { title: 'Before you set out', parts: [words('Buy more rope than you think you need. '), { kind: 'bold', inside: [words('Two coils')] }, words(' will get you as far as Tern Rock.\n\nThe full price list is on '), { kind: 'link', link: 0, site: 'example.com', inside: [words('my spreadsheet')] }, words('.')] },
    { title: 'The northern harbours', parts: [{ kind: 'picture', src: cover('saltwind') }, { kind: 'list', ordered: false, inside: [{ kind: 'item', inside: [words('Tern Rock: tea, rope and a dry bed')] }, { kind: 'item', inside: [words('Low Hallow: charts, but only in the morning')] }] }] },
    { title: 'The southern harbours', parts: [{ kind: 'spoiler', inside: [words('The lighthouse keeper sells the last chart.')] }] },
    { title: 'Prices', parts: [{ kind: 'table', inside: [{ kind: 'row', inside: [{ kind: 'cell', head: true, inside: [words('Harbour')] }, { kind: 'cell', head: true, inside: [words('Rope')] }] }, { kind: 'row', inside: [{ kind: 'cell', head: false, inside: [words('Tern Rock')] }, { kind: 'cell', head: false, inside: [words('12')] }] }] }] },
  ],
};

export const examplePost: PostPage = {
  leftOut: false,
  parts: [
    { kind: 'paragraph', inside: [{ kind: 'text', text: 'Hello, sailors. ' }, { kind: 'bold', inside: [{ kind: 'text', text: 'Northern Waters' }] }, { kind: 'text', text: ' is out today, and it’s free for everyone who has Saltwind. It adds the coldest sea we’ve made, and two ships that can cross it.' }] },
    { kind: 'picture', src: cover('thaw') },
    { kind: 'heading', level: 2, inside: [{ kind: 'text', text: 'What’s new' }] },
    {
      kind: 'list',
      ordered: false,
      inside: [
        { kind: 'item', inside: [{ kind: 'text', text: 'A new sea to chart, with 14 harbours' }] },
        { kind: 'item', inside: [{ kind: 'text', text: 'Two ships:' }, { kind: 'list', ordered: false, inside: [{ kind: 'item', inside: [{ kind: 'text', text: 'The Tern, which is quick' }] }, { kind: 'item', inside: [{ kind: 'text', text: 'The Walrus, which isn’t' }] }] }] },
        { kind: 'item', inside: [{ kind: 'text', text: 'Storms can be waited out in any harbour' }] },
      ],
    },
    { kind: 'video', link: 0 },
    { kind: 'heading', level: 3, inside: [{ kind: 'text', text: 'Fixed' }] },
    { kind: 'paragraph', inside: [{ kind: 'text', text: 'Gulls no longer follow you below deck. The full list is in ' }, { kind: 'link', link: 1, site: 'example.com', inside: [{ kind: 'text', text: 'our ship’s log' }] }, { kind: 'text', text: '.' }] },
    { kind: 'table', inside: [{ kind: 'row', inside: [{ kind: 'cell', head: true, inside: [{ kind: 'text', text: 'Ship' }] }, { kind: 'cell', head: true, inside: [{ kind: 'text', text: 'Knots' }] }] }, { kind: 'row', inside: [{ kind: 'cell', head: false, inside: [{ kind: 'text', text: 'The Tern' }] }, { kind: 'cell', head: false, inside: [{ kind: 'text', text: '18' }] }] }] },
    { kind: 'quote', inside: [{ kind: 'text', text: 'Fair winds, from all six of us.' }] },
  ],
};

const inRecap = (id: keyof typeof covers, name: string, minutes: number, sessions: number) => ({ id, name, cover: cover(id), hero: null, minutes, sessions });

export const exampleRecap = (id: string): Recap => {
  const year = !id.includes('-');
  const times = year ? 9 : 1;
  const games = [inRecap('thaw', 'The Long Thaw', 1130 * times, 14 * times), inRecap('saltwind', 'Saltwind', 565 * times, 8 * times), inRecap('rook', 'Rook & Ember', 330 * times, 5 * times), inRecap('comet', 'Paper Comet', 175 * times, 3 * times), inRecap('diner', 'Low Orbit Diner', 100 * times, 2 * times)];
  return {
    id,
    soFar: id === '2027-01',
    closes: year ? '2028-01-07' : '2027-02-03',
    minutes: 2300 * times,
    missedMinutes: 80,
    days: 22 * times,
    gameCount: 5,
    games,
    stores: [
      { store: 'steam', minutes: 1695 * times },
      { store: 'gog', minutes: 330 * times },
      { store: 'xbox', minutes: 175 * times },
      { store: 'epic', minutes: 100 * times },
    ],
    longest: { game: 'The Long Thaw', minutes: 190, day: '2027-01-17' },
    busiestWeekday: 6,
    achievements: { count: 9 * times, games: 3, rarest: { name: 'First Snow', game: 'The Long Thaw', rarity: 4 } },
    months: year ? [2300, 1500, 1720, 900, 640, 380, 1250, 2100, 1660, 2450, 3100, 2700] : [],
  };
};

export const exampleRecaps: Recaps = {
  open: ['2027-01'],
  due: '2027-01',
  past: ['2026-12', '2026-11', '2026'].map((id) => ({ id, minutes: exampleRecap(id).minutes, game: 'The Long Thaw', cover: cover('thaw') })),
};

/** Each game's days, which add up to what the library says for one that only Aether times. */
export function examplePlayDays(id: string): PlayDays {
  const played: Record<string, number[]> = { 'own:1': [0, 0, 0, 0, 0, 0, 0, 0, 40, 0, 75, 0, 0, 20], diner: [0, 0, 0, 55, 0, 0, 120, 0, 65, 145, 0, 0, 0, 0], saltwind: [0, 30, 0, 0, 45, 0, 0, 80, 0, 0, 120, 0, 105, 0] };
  const days = (played[id] ?? Array<number>(14).fill(0)).map((minutes, at) => ({ day: new Date(Date.now() - (13 - at) * 86_400_000).toLocaleDateString('sv-SE'), minutes }));
  const game = exampleHome.library.find((game) => game.id === id);
  const history = days.flatMap(({ day, minutes }, at) => (minutes ? [{ started: new Date(`${day}T${17 + (at % 4)}:${10 + at * 3}:00`).toISOString(), minutes, finished: true }] : [])).reverse();
  // Saltwind is mostly for after work, and the diner for a bit of everything.
  const share = id === 'saltwind' ? [0.06, 0.17, 0.66, 0.11] : [0.31, 0.24, 0.35, 0.1];
  const all = days.reduce((sum, { minutes }) => sum + minutes, 0) * 3;
  const [morning, afternoon, evening, night] = share.map((part) => Math.round(all * part)) as [number, number, number, number];
  return { times: { morning, afternoon, evening, night }, history, minutes: days.reduce((sum, { minutes }) => sum + minutes, 0), missedMinutes: id === 'saltwind' ? 40 : 0, days, since: new Date(Date.now() - 40 * 86_400_000).toLocaleDateString('sv-SE'), minutesTimed: game?.minutesTimed ?? days.reduce((sum, { minutes }) => sum + minutes, 0) };
}

/** A made-up year, with quiet weeks and busy ones. The last week is the same as `exampleWeek`. */
export const exampleYear = (): PlayYear => {
  const today = new Date();
  const length = 52 * 7 + ((today.getDay() + 6) % 7) + 1;
  const games = ['Saltwind', 'The Long Thaw', 'Copper Choir', 'Night Bus'];
  const days = Array.from({ length }, (_, at) => {
    const ago = length - 1 - at;
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago, 12);
    const chance = Math.abs(Math.sin(at * 12.9898) * 43758.5453) % 1;
    const busy = 0.35 + 0.3 * Math.sin(at / 23) + (date.getDay() % 6 ? 0 : 0.25);
    const minutes = ago < 7 ? exampleWeek.days[6 - ago]!.minutes : chance < busy ? Math.round((chance / busy) ** 2 * 380 + 10) : 0;
    return { day: date.toLocaleDateString('sv-SE'), minutes, most: minutes ? games[Math.floor(at / 30) % games.length]! : null };
  });
  return { days, since: null };
};

export const exampleWeek: Week = {
  minutes: 745,
  missedMinutes: 40,
  days: [95, 0, 140, 60, 205, 120, 85].map((minutes, at) => ({ day: new Date(Date.now() - (6 - at) * 86_400_000).toLocaleDateString('sv-SE'), minutes })),
  gameCount: 4,
  most: 'The Long Thaw',
  since: null,
};

/** Each is its id, how far the owner has got, how far there is to go, and how many days ago it was earned. */
const BADGES: [id: string, done: number, goal: number, ago: number | null][] = [
  ['days-3', 3, 3, 64],
  ['days-7', 7, 7, 1],
  ['days-30', 11, 30, null],
  ['games-10', 10, 10, 90],
  ['games-25', 17, 25, null],
  ['games-50', 17, 50, null],
  ['hours-100', 100, 100, 71],
  ['hours-500', 412, 500, null],
  ['hours-1000', 412, 1000, null],
  ['one-game-100', 86, 100, null],
  ['unlocked-50', 50, 50, 40],
  ['unlocked-250', 131, 250, null],
  ['finished-1', 1, 1, 22],
  ['finished-5', 2, 5, null],
  ['stores-3', 3, 3, 90],
  ['early', 25, 60, null],
  ['late', 60, 60, 12],
];

export const exampleBadges = (filled: boolean): Badges => ({
  all: BADGES.map(([id, done, goal, ago]) => ({ id, done: filled ? done : 0, goal, earned: filled && ago !== null ? new Date(Date.now() - ago * 86_400_000).toISOString() : null })),
  fresh: [],
});

/** Each with its place and price, and whether it is in use if it is unlocked. */
const NIMBUS_ITEMS: [string, NimbusItem['place'], number, boolean?][] = [
  ['beanie', 'head', 150, false],
  ['cap', 'head', 200],
  ['flower-crown', 'head', 300],
  ['top-hat', 'head', 500],
  ['wizard-hat', 'head', 800, true],
  ['crown', 'head', 1500],
  ['round-glasses', 'face', 150, false],
  ['sunglasses', 'face', 300],
  ['star-glasses', 'face', 600],
  ['bow-tie', 'neck', 150],
  ['scarf', 'neck', 250, true],
  ['medal', 'neck', 700],
  ['red-cape', 'cape', 300],
  ['green-cape', 'cape', 300],
  ['night-cape', 'cape', 900, true],
  ['plant', 'thing', 150, true],
  ['lamp', 'thing', 250, true],
  ['record-player', 'thing', 450],
  ['fish-tank', 'thing', 700, true],
  ['telescope', 'thing', 900],
  ['arcade', 'thing', 1200, true],
  ['striped-wall', 'wall', 200],
  ['starry-wall', 'wall', 600, true],
  ['rainbow-rug', 'rug', 400, true],
  ['night-rug', 'rug', 250],
  ['cloud-bed', 'bed', 600, true],
];

export const exampleStardust: Stardust = {
  balance: 640,
  earned: 6790,
  fresh: 0,
  freshFor: 0,
  items: NIMBUS_ITEMS.map(([id, place, price, used]) => ({ id, place, price, unlocked: used !== undefined, used: used === true })),
};
