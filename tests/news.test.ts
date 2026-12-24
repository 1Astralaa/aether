import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../src/main/database';
import { ActivityLog } from '../src/main/net/activity';
import { NetworkGate } from '../src/main/net/gate';
import { KEEP_NEWS_FOR, News, TOO_OLD } from '../src/main/news/news';
import { Pictures } from '../src/main/shop/pictures';
import { epicNews } from '../src/main/stores/epic/news';
import { gogNews } from '../src/main/stores/gog/news';
import { steamNews } from '../src/main/stores/steam/news';
import { xboxNews } from '../src/main/stores/xbox/news';
import { emptyLine, endDay, percentOff, saleNote, saleTitle } from '../src/renderer/lib/news';
import type { StoreId, StoreNews } from '../src/shared/home';
import { newFolder } from './fixtures';

// Made-up answers in the layout each store uses. None of these games or sales are real.

const NOW = Date.parse('2026-12-24T12:00:00Z');
const ENDS = '2027-01-04T18:00:00.000Z';

const steamItem = (id: number, name: string, now: number, was: number, over = {}, price = {}) => ({
  appid: id,
  type: 0,
  name,
  best_purchase_option: {
    final_price_in_cents: String(now),
    original_price_in_cents: String(was),
    formatted_final_price: `£${now / 100}`,
    active_discounts: [{ discount_end_date: Date.parse(ENDS) / 1000 }],
    ...price,
  },
  assets: { asset_url_format: `steam/apps/${id}/${'${FILENAME}'}?t=1`, header: 'header.jpg' },
  ...over,
});
const steam = {
  response: {
    metadata: { total_matching_records: 1234 },
    store_items: [
      steamItem(11, 'Half Price', 1000, 2000),
      steamItem(12, 'Not really less', 2000, 2000),
      steamItem(13, 'Not a discount', 1000, 2000, {}, { price_cannot_be_displayed_as_discount: true }),
      steamItem(14, 'In dollars', 1000, 2000, {}, { formatted_final_price: '$10' }),
      steamItem(15, 'Adults only', 1000, 2000, { content_descriptorids: [3] }),
      steamItem(16, 'No end', 500, 2000, {}, { active_discounts: [] }),
      null,
    ],
  },
};
const front = (words: string, picture = 'https://shared.fastly.steamstatic.com/sale.jpg?t=1') =>
  `<html><head><meta property="og:description" content="${words}">\n<meta property="og:image" content="${picture}"></head></html>`;
const WINTER = 'The Steam Winter Sale is on now — find great deals on thousands of games!';

const epicItem = (id: string, now: number, was: number, over = {}) => ({
  offer: {
    id,
    title: `Epic ${id}`,
    offerType: 'BASE_GAME',
    productSlug: `epic-${id}/home`,
    price: { totalPrice: { discountPrice: now, originalPrice: was, currencyCode: 'GBP' }, lineOffers: [{ appliedRules: [{ endDate: ENDS }] }] },
    keyImages: [{ type: 'OfferImageWide', url: 'https://evil.example/x.jpg' }],
    ...over,
  },
});
const epicFront = {
  data: { Storefront: { storefrontModulesPaginated: { modules: [
    { id: 'something-else', offers: [epicItem('other', 1, 2)] },
    { id: 'games-on-sale', offers: [epicItem('one', 500, 2000), epicItem('one', 500, 2000), epicItem('costume', 1, 2, { offerType: 'ADD_ON' }), epicItem('full', 2000, 2000), { offer: null }] },
  ] } } },
};
const epicFree = (title: string) => ({ data: { Catalog: { searchStore: { elements: [{ title: 'A free game' }, { title }] } } } });

const gog = {
  productCount: 567,
  products: [
    { id: '21', title: 'Old Game', storeLink: 'https://www.gog.com/en/game/old', price: { finalMoney: { amount: '3.95', currency: 'GBP' }, baseMoney: { amount: '7.89', currency: 'GBP' } } },
    { id: '22', title: 'Wrong site', storeLink: 'https://elsewhere.example/', price: { finalMoney: { amount: '1', currency: 'GBP' }, baseMoney: { amount: '2', currency: 'GBP' } } },
  ],
};

const xboxProduct = (id: string, now: number, was: number, ends: string) => ({
  ProductId: id,
  ProductKind: 'Game',
  LocalizedProperties: [{ ProductTitle: `Xbox ${id}` }],
  DisplaySkuAvailabilities: [
    {
      Sku: { SkuType: 'full' },
      Availabilities: [
        {
          Actions: ['Purchase'],
          Conditions: { EndDate: ends, ClientConditions: { AllowedPlatforms: [{ PlatformName: 'Windows.Desktop' }] } },
          OrderManagementData: { Price: { ListPrice: now, MSRP: was, CurrencyCode: 'GBP' } },
        },
      ],
    },
  ],
});
const xbox = { Products: [xboxProduct('ABCDEFGH1234', 7.49, 49.99, ENDS), xboxProduct('ABCDEFGH5678', 5, 5, ENDS), xboxProduct('ABCDEFGH9012', 1, 2, '9998-12-30T00:00:00.0000000Z')] };

function answer({ hostname, pathname }: URL): Response {
  if (hostname === 'store.steampowered.com') return new Response(front(WINTER));
  if (hostname === 'api.steampowered.com') return Response.json(steam);
  if (hostname === 'catalog.gog.com') return Response.json(gog);
  if (pathname === '/storefrontLayout') return Response.json(epicFront);
  if (pathname === '/freeGamesPromotions') return Response.json(epicFree('Mystery Game 10 - Holiday Sale 2026'));
  if (pathname.includes('productFamilies')) return Response.json({ ProductIds: ['ABCDEFGH1234'], HasMorePages: true });
  if (hostname === 'displaycatalog.mp.microsoft.com') return Response.json(xbox);
  return new Response(Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
}

async function setUp(send: (url: URL) => Response | Promise<Response> = answer) {
  const db = openDatabase(':memory:');
  const sent = vi.fn(async (url: URL) => send(url));
  const gate = new NetworkGate(new ActivityLog(db), sent);
  gate.setOnline(true);
  const opened: string[] = [];
  const clock = { now: NOW };
  const news = new News(db, gate, [steamNews, epicNews, gogNews, xboxNews], new Pictures(await newFolder()), async (page) => void opened.push(page), () => clock.now);
  return { db, sent, gate, opened, clock, news };
}

const from = (all: StoreNews[], store: StoreId) => all.find((one) => one.store === store)!;

describe('loading sales', () => {
  it('makes no request while Offline', async () => {
    const { news, sent, gate } = await setUp();
    gate.setOnline(false);
    const all = await news.load(true);
    expect(sent).not.toHaveBeenCalled();
    expect(all.map(({ store, checkedAt, games, failed }) => ({ store, checkedAt, games, failed }))).toEqual(
      (['steam', 'epic', 'gog', 'xbox'] as const).map((store) => ({ store, checkedAt: null, games: [], failed: false })),
    );
  });

  it('stops partway without blaming the stores when Aether goes Offline', async () => {
    const { news, gate } = await setUp(() => new Promise<Response>(() => {}));
    const send = vi.fn((_url: URL, { signal }: RequestInit) => new Promise<Response>((_done, fail) => signal!.addEventListener('abort', () => fail(signal!.reason))));
    Object.assign(gate, { send });
    const loading = news.load(true);
    gate.setOnline(false);
    expect((await loading).every(({ failed }) => !failed)).toBe(true);
  });

  it('reads each store, and leaves out anything that isn’t really a lower price in pounds', async () => {
    const all = await (await setUp()).news.load(false);
    const short = (store: StoreId) => from(all, store).games.map(({ name, pence, was, ends }) => ({ name, pence, was, ends }));
    expect(from(all, 'steam')).toMatchObject({ name: 'Steam Winter Sale', count: 1234, failed: false });
    expect(short('steam')).toEqual([{ name: 'Half Price', pence: 1000, was: 2000, ends: ENDS }, { name: 'No end', pence: 500, was: 2000, ends: null }]);
    expect(from(all, 'epic')).toMatchObject({ name: 'Holiday Sale 2026', count: null });
    expect(short('epic')).toEqual([{ name: 'Epic one', pence: 500, was: 2000, ends: ENDS }]);
    // Its picture was on a site that isn't Epic's.
    expect(from(all, 'epic').games[0]!.cover).toBeNull();
    expect(from(all, 'gog')).toMatchObject({ name: null, count: 567 });
    expect(short('gog')).toEqual([{ name: 'Old Game', pence: 395, was: 789, ends: null }]);
    expect(short('xbox')).toEqual([{ name: 'Xbox ABCDEFGH1234', pence: 749, was: 4999, ends: ENDS }, { name: 'Xbox ABCDEFGH9012', pence: 100, was: 200, ends: null }]);
  });

  it('only names a sale in the store’s own words', async () => {
    for (const words of ['Steam is the ultimate destination for playing games.', 'The Steam Winter Sale starts soon', 'The Steam &lt;b&gt;Big&lt;/b&gt; Sale is on now', 'The Steam Winter Sale is on nowhere']) {
      const { news } = await setUp((url) => (url.hostname === 'store.steampowered.com' ? new Response(front(words)) : url.pathname === '/freeGamesPromotions' ? Response.json(epicFree('The Garage Sale 2026')) : answer(url)));
      const all = await news.load(false);
      expect(from(all, 'steam')).toMatchObject({ name: null, banner: null, count: 1234 });
      expect(from(all, 'epic').name).toBeNull();
    }
  });

  it('keeps the prices when only the name can’t be read', async () => {
    const { news } = await setUp((url) => (url.hostname === 'store.steampowered.com' || url.pathname === '/freeGamesPromotions' ? new Response('', { status: 500 }) : answer(url)));
    const all = await news.load(false);
    expect(from(all, 'steam')).toMatchObject({ name: null, count: 1234, failed: false });
    expect(from(all, 'epic').games).toHaveLength(1);
  });

  it('says which store failed, and still shows the others', async () => {
    const { news } = await setUp((url) => (url.hostname === 'catalog.gog.com' ? Response.json({ changed: true }) : answer(url)));
    const all = await news.load(false);
    expect(all.filter(({ failed }) => failed).map(({ store }) => store)).toEqual(['gog']);
    expect(from(all, 'steam').games).toHaveLength(2);
  });

  it('asks again only after a few hours, unless told to', async () => {
    const { news, sent, clock } = await setUp();
    await news.load(false);
    sent.mockClear();
    clock.now += KEEP_NEWS_FOR - 1;
    await news.load(false);
    expect(sent).not.toHaveBeenCalled();
    clock.now += 1;
    await news.load(false);
    expect(sent).toHaveBeenCalled();
    sent.mockClear();
    // Two at once only ask once.
    await Promise.all([news.load(true), news.load(true)]);
    expect(sent.mock.calls.filter(([url]) => url.hostname === 'catalog.gog.com')).toHaveLength(1);
  });
});

describe('sales that are over', () => {
  it('drops prices that have ended, and the sale’s name once they all have', async () => {
    const { news, clock, gate } = await setUp((url) => (url.hostname === 'api.steampowered.com' ? Response.json({ response: { ...steam.response, store_items: [steamItem(11, 'Half Price', 1000, 2000)] } }) : answer(url)));
    clock.now = Date.parse(ENDS) - 60_000;
    await news.load(false);
    gate.setOnline(false);
    expect(from(news.get(), 'steam')).toMatchObject({ name: 'Steam Winter Sale', games: [{ name: 'Half Price' }] });
    clock.now = Date.parse(ENDS);
    expect(from(news.get(), 'steam')).toMatchObject({ name: null, banner: null, count: null, games: [] });
  });

  it('asks straight away when a sale has ended since the last check', async () => {
    const { news, clock, sent } = await setUp();
    clock.now = Date.parse(ENDS) - 60_000;
    await news.load(false);
    sent.mockClear();
    clock.now += 120_000;
    await news.load(false);
    expect(sent.mock.calls.map(([url]) => url.pathname)).toContain('/storefrontLayout');
  });

  it('shows nothing from days ago, because it can’t know what is on now', async () => {
    const { news, clock, gate } = await setUp();
    await news.load(false);
    gate.setOnline(false);
    clock.now += TOO_OLD - 1;
    expect(from(news.get(), 'gog').games).toHaveLength(1);
    clock.now += 1;
    expect(from(news.get(), 'gog')).toMatchObject({ checkedAt: null, count: null, games: [] });
  });
});

it('downloads a picture once, only when it is shown', async () => {
  const { news, sent } = await setUp();
  const banner = from(await news.load(false), 'steam').banner!;
  expect(sent.mock.calls.some(([url]) => url.hostname.endsWith('steamstatic.com'))).toBe(false);
  expect(existsSync((await news.pictureFile(banner))!)).toBe(true);
  sent.mockClear();
  await news.pictureFile(banner);
  expect(sent).not.toHaveBeenCalled();
  for (const bad of ['aether-art://news/../../secret', banner.replace('news', 'shop'), 'nonsense']) expect(await news.pictureFile(bad)).toBeNull();
});

it('only opens pages the store itself listed', async () => {
  const { news, opened, db } = await setUp();
  await news.load(false);
  expect((await news.openGame('steam', '11')).ok).toBe(true);
  expect((await news.openGame('gog', '11')).ok).toBe(false);
  expect((await news.openSale('steam')).ok).toBe(true);
  db.exec("UPDATE news SET value = replace(value, 'https://www.gog.com/', 'https://elsewhere.example/')");
  expect((await news.openGame('gog', '21')).ok).toBe(false);
  expect(opened).toEqual(['https://store.steampowered.com/app/11/', 'https://store.steampowered.com/specials']);
});

describe('wording', () => {
  const plain: StoreNews = { store: 'gog', checkedAt: ENDS, name: null, banner: null, count: 1, games: [], failed: false };
  const game = { id: '1', name: 'A', cover: null, pence: 395, was: 789, ends: null };

  it('names the store once', () => {
    expect(saleTitle(plain)).toBe('On sale at GOG');
    expect(saleTitle({ ...plain, store: 'steam', name: 'Steam Winter Sale' })).toBe('Steam Winter Sale');
    expect(saleTitle({ ...plain, store: 'epic', name: 'Holiday Sale 2026' })).toBe('Epic Holiday Sale 2026');
  });
  it('says how many games are reduced, and what the store leaves out', () => {
    expect(saleNote({ ...plain, games: [game] })).toBe('1 game reduced. GOG doesn’t say when these prices end.');
    expect(saleNote({ ...plain, store: 'steam', count: 75021, games: [game] })).toBe('75,021 games reduced.');
    expect(saleNote(plain)).toBe('');
  });
  it('gives the day a price ends, or the time on the last day', () => {
    const now = new Date(2026, 11, 24, 12);
    expect(endDay(new Date(2027, 0, 4, 18).toISOString(), now)).toBe('4 January');
    expect(endDay(new Date(2026, 11, 24, 18).toISOString(), now)).toBe('today at 18:00');
    expect(endDay(new Date(2027, 9, 4, 18).toISOString(), now)).toBe('4 October 2027');
  });
  it('rounds a discount as the stores do', () => {
    expect(percentOff(game)).toBe(50);
    expect(percentOff({ ...game, pence: 1499, was: 5999 })).toBe(75);
  });
  it('explains an empty store', () => {
    expect(emptyLine({ ...plain, failed: true }, true, false)).toContain('couldn’t be reached');
    expect(emptyLine(plain, true, false)).toBe('GOG has no reduced games to show right now.');
    expect(emptyLine({ ...plain, checkedAt: null }, false, false)).toContain('Offline');
  });
});
