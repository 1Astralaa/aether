// Invented games from the design concept. Only the preview uses this file: it is never part of the app.
import type { HomeData, LibraryGame, StoreGame, StoreId } from '../src/shared/home';
import covers from './covers.json';

const cover = (id: keyof typeof covers) => `data:image/svg+xml,${encodeURIComponent(covers[id])}`;

/** Midday, this many days before today. */
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(12, 50, 0, 0);
  return date.toISOString();
};

const owned = (
  id: keyof typeof covers,
  name: string,
  stores: StoreId[],
  hours: number,
  lastDaysAgo: number | null,
  minutesThisWeek = 0,
  installed = true,
): LibraryGame => ({
  id,
  name,
  kind: 'game',
  cover: cover(id),
  hero: null,
  stores,
  installed,
  sizeBytes: (3 + name.length * 2.3) * 1024 ** 3,
  minutesPlayed: hours * 60,
  minutesThisWeek,
  lastPlayed: lastDaysAgo === null ? null : daysAgo(lastDaysAgo),
});

const forSale = (id: keyof typeof covers, name: string, prices: Partial<Record<StoreId, number>>, ownedOn: StoreId[] = []): StoreGame => ({
  id,
  name,
  cover: cover(id),
  ownedOn,
  prices: Object.entries(prices).map(([store, pence]) => ({ store: store as StoreId, pence })),
});

export const exampleHome: HomeData = {
  library: [
    owned('saltwind', 'Saltwind', ['steam', 'gog'], 41, 1, 440),
    owned('diner', 'Low Orbit Diner', ['epic'], 12, 4, 145),
    owned('thaw', 'The Long Thaw', ['steam', 'epic'], 63, 10),
    owned('marrow', 'Marrow Keep', ['gog'], 8, 22),
    owned('comet', 'Paper Comet', ['xbox'], 5, 26),
    owned('rook', 'Rook & Ember', ['steam'], 27, 34),
    owned('ninefold', 'Ninefold', ['steam'], 0, null, 0, false),
    owned('copper', 'Copperline', ['steam'], 19, 61, 0, false),
    owned('hollow', 'Hollow Season', ['xbox'], 0, null, 0, false),
    owned('nightbus', 'Nightbus', ['epic'], 2, 80, 0, false),
    owned('kite', 'Kite District', ['steam', 'gog'], 34, 120, 0, false),
    owned('under', 'Undergrove', ['xbox'], 16, 150, 0, false),
  ],
  store: {
    checkedAt: daysAgo(0),
    more: [],
    games: [
      forSale('glass', 'Glasshouse Protocol', { steam: 2499, epic: 2499, gog: 2124, xbox: 2499 }),
      forSale('mire', 'Mire', { steam: 1749, epic: 1311, gog: 1749 }),
      forSale('harbour', 'Harbour Nine', { steam: 3350, epic: 3350, xbox: 2999 }),
      forSale('monsoon', 'Arcade Monsoon', { steam: 850, epic: 680, gog: 850 }),
      forSale('ferrous', 'Little Ferrous', { steam: 1199, gog: 1139, xbox: 1199 }),
      forSale('copper', 'Copperline', { gog: 1599 }, ['steam']),
    ],
  },
};
