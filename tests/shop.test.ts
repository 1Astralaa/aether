import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../src/main/database';
import { ActivityLog } from '../src/main/net/activity';
import { NetworkGate } from '../src/main/net/gate';
import { addressOn, pence, plain, released } from '../src/main/shop/feed';
import { Pictures } from '../src/main/shop/pictures';
import { KEEP_ABOUT_FOR, KEEP_FOR, Shop } from '../src/main/shop/shop';
import { sameName } from '../src/main/same-name';
import { epicFeed } from '../src/main/stores/epic/shop';
import { gogFeed } from '../src/main/stores/gog/shop';
import { steamFeed } from '../src/main/stores/steam/shop';
import { xboxFeed } from '../src/main/stores/xbox/shop';
import { groupActivity } from '../src/renderer/lib/settings';
import type { LibraryGame } from '../src/shared/home';
import { newFolder } from './fixtures';

// Made-up answers in the layout each store uses. None of these games are real.

const steamItem = (id: unknown, name: string, cents: number | null, over = {}) => ({
  appid: id,
  type: 0,
  name,
  ...(cents === null ? {} : { best_purchase_option: { final_price_in_cents: String(cents), formatted_final_price: `£${cents / 100}` } }),
  assets: { asset_url_format: `steam/apps/${id}/${'${FILENAME}'}?t=1`, header: 'abc/header.jpg' },
  ...over,
});
const steam = {
  response: {
    metadata: { total_matching_records: 120 },
    store_items: [
      steamItem(11, 'Test Game: One™', 1999),
      steamItem(12, 'An extra', 100, { type: 4 }),
      steamItem(13, 'In dollars', 100, { best_purchase_option: { final_price_in_cents: '100', formatted_final_price: '$1.00' } }),
      steamItem('14', 'Bad id', 100),
      steamItem(15, 'No price', null),
      steamItem(16, 'Steam Machine', 87900),
      steamItem(17, 'Adults only', 100, { content_descriptorids: [3] }),
      steamItem(18, 'Costs Nothing', null, { is_free: true }),
      null,
    ],
  },
};
const gog = {
  pages: 1,
  products: [
    { id: '21', title: 'Test Game One', storeLink: 'https://www.gog.com/en/game/one', coverHorizontal: 'https://images.gog-statics.com/21.jpg', price: { finalMoney: { amount: '14.99', currency: 'GBP' } } },
    { id: '22', title: 'Not out yet', storeLink: 'https://www.gog.com/en/game/two', price: null },
    { id: '23', title: 'Wrong site', storeLink: 'https://elsewhere.example/', price: { finalMoney: { amount: '1.00', currency: 'GBP' } } },
  ],
};
const epic = {
  data: { Catalog: { searchStore: { elements: [
    { id: 'e1', title: 'Free Thing', productSlug: 'free-thing/home', price: { totalPrice: { discountPrice: 0, currencyCode: 'GBP' } }, keyImages: [{ type: 'OfferImageWide', url: 'https://evil.example/x.jpg' }] },
    { id: 'e2', title: 'No page', productSlug: '../../x', price: { totalPrice: { discountPrice: 0, currencyCode: 'GBP' } } },
  ] } } },
};
const sale = (price: number, over = {}) => ({
  Actions: ['Purchase'],
  Conditions: { ClientConditions: { AllowedPlatforms: [{ PlatformName: 'Windows.Desktop' }] } },
  OrderManagementData: { Price: { ListPrice: price, CurrencyCode: 'GBP' } },
  ...over,
});
const xboxProducts = {
  Products: [
    {
      ProductId: 'ABCDEFGH1234',
      ProductKind: 'Game',
      LocalizedProperties: [{ ProductTitle: 'Test game one', Images: [{ ImagePurpose: 'SuperHeroArt', Uri: '//store-images.s-microsoft.com/image/1' }] }],
      DisplaySkuAvailabilities: [
        { Sku: { SkuType: 'trial' }, Availabilities: [sale(0)] },
        { Sku: { SkuType: 'full' }, Availabilities: [sale(24.99), sale(5, { Remediations: [{}] }), sale(0, { Actions: ['License'] }), sale(9, { Conditions: { ClientConditions: { AllowedPlatforms: [{ PlatformName: 'Windows.Xbox' }] } } })] },
      ],
    },
    { ProductId: 'ABCDEFGH5678', ProductKind: 'Durable', LocalizedProperties: [{ ProductTitle: 'Test game one car' }], DisplaySkuAvailabilities: [{ Sku: { SkuType: 'full' }, Availabilities: [sale(3)] }] },
  ],
};
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

function answer({ hostname, pathname }: URL): Response {
  if (hostname === 'store.steampowered.com') return Response.json({ items: [{ id: 11 }, { id: 'bad' }] });
  if (hostname === 'api.steampowered.com') return Response.json(steam);
  if (hostname === 'catalog.gog.com') return Response.json(gog);
  if (hostname === 'api.gog.com') return Response.json({});
  if (hostname === 'store-site-backend-static.ak.epicgames.com') return Response.json(epic);
  if (pathname.includes('productFamilies')) return Response.json({ ProductIds: ['ABCDEFGH1234', 'bad', 7], HasMorePages: false });
  if (hostname === 'displaycatalog.mp.microsoft.com') return Response.json(xboxProducts);
  return new Response(JPEG);
}

async function setUp(send: (url: URL) => Response | Promise<Response> = answer, library: LibraryGame[] = []) {
  const db = openDatabase(':memory:');
  const activity = new ActivityLog(db);
  const sent = vi.fn(async (url: URL) => send(url));
  const gate = new NetworkGate(activity, sent);
  gate.setOnline(true);
  const opened: string[] = [];
  const clock = { now: Date.parse('2026-12-24T12:00:00Z') };
  const pictures = new Pictures(await newFolder());
  const shop = new Shop(db, gate, [steamFeed, epicFeed, gogFeed, xboxFeed], pictures, async () => library, async (page) => void opened.push(page), () => clock.now);
  const asked = () => sent.mock.calls.map(([url]) => decodeURIComponent(url.href));
  return { activity, sent, asked, gate, opened, shop, db, clock };
}

describe('loading the stores', () => {
  it('makes no request while Offline', async () => {
    const { shop, sent, gate } = await setUp();
    gate.setOnline(false);
    expect(await shop.load(true)).toMatchObject({ store: null });
    await shop.more([]);
    await shop.search('test game');
    expect(sent).not.toHaveBeenCalled();
  });

  it('puts one game sold by several stores together, and skips anything it can’t use', async () => {
    const { shop } = await setUp();
    const { ok, message, store } = await shop.load(false);
    expect({ ok, message }).toEqual({ ok: true, message: '' });
    expect(store!.more).toEqual(['steam']);
    expect(store!.games.map(({ id }) => id).toSorted()).toEqual(['costs-nothing', 'free-thing', 'test-game-one']);
    const game = store!.games.find(({ id }) => id === 'test-game-one')!;
    expect(game.prices.toSorted((a, b) => a.pence - b.pence)).toEqual([{ store: 'gog', pence: 1499 }, { store: 'steam', pence: 1999 }, { store: 'xbox', pence: 2499 }]);
    // Its picture was on a site that isn't Epic's.
    expect(store!.games.find(({ id }) => id === 'free-thing')!.cover).toBeNull();
  });

  it('uses what it has for a few hours, then asks again', async () => {
    const { shop, sent, clock } = await setUp();
    await shop.load(false);
    sent.mockClear();
    clock.now += KEEP_FOR - 1;
    await shop.load(false);
    await shop.get();
    expect(sent).not.toHaveBeenCalled();
    clock.now += 1;
    await shop.load(false);
    expect(sent).toHaveBeenCalled();
    sent.mockClear();
    await shop.load(true);
    expect(sent).toHaveBeenCalled();
  });

  it('loads the next page only from stores that have one, and keeps games in place', async () => {
    let page = 0;
    const { shop, asked, sent } = await setUp((url) => {
      if (url.hostname !== 'api.steampowered.com' || page++ === 0) return answer(url);
      return Response.json({ response: { metadata: { total_matching_records: 60 }, store_items: [steamItem(11, 'Test Game: One™', 1500), steamItem(21, 'Second page', 500)] } });
    });
    const first = (await shop.load(false)).store!.games.map(({ id }) => id);
    sent.mockClear();
    expect((await shop.more(['gog'])).store!.games).toHaveLength(first.length);
    expect(sent).not.toHaveBeenCalled();
    const { store } = await shop.more([]);
    expect(asked()).toHaveLength(1);
    expect(asked()[0]).toContain('"start":50');
    expect(store!.games.map(({ id }) => id)).toEqual([...first, 'second-page']);
    expect(store!.more).toEqual([]);
  });

  it('keeps going when stores fail, keeps their earlier games, and tries only them again', async () => {
    let broken = false;
    const { shop, asked, sent } = await setUp((url) => {
      if (broken && url.hostname === 'api.steampowered.com') return new Response('no', { status: 429 });
      if (broken && url.hostname === 'catalog.gog.com') return new Response('<html>');
      return answer(url);
    });
    broken = true;
    const { ok, message } = await shop.load(false);
    expect(ok).toBe(false);
    expect(message).toContain('Steam and GOG couldn’t be reached');
    broken = false;
    sent.mockClear();
    expect((await shop.load(false)).ok).toBe(true);
    expect(asked().some((address) => address.includes('epicgames') || address.includes('microsoft'))).toBe(false);
    broken = true;
    expect((await shop.load(true)).store!.games).toHaveLength(3);
  });

  it('says so when a store’s first page has nothing it can read', async () => {
    const { shop } = await setUp(() => Response.json({ changed: true }));
    expect(await shop.load(false)).toMatchObject({ ok: false, store: null, message: expect.stringContaining('Steam, Epic, GOG and Xbox') });
  });

  it('says nothing about the stores when it is switched Offline partway', async () => {
    const { shop, gate } = await setUp(() => {
      gate.setOnline(false);
      throw new Error('stopped');
    });
    expect((await shop.load(false)).message).toBe('');
  });

  it('knows which games the owner already has', async () => {
    const { shop } = await setUp(answer, [{ name: 'TEST GAME ONE', stores: ['steam'] } as LibraryGame]);
    expect((await shop.load(false)).store!.games.find(({ id }) => id === 'test-game-one')!.ownedOn).toEqual(['steam']);
  });
});

describe('searching the stores', () => {
  it('adds games with those words, and doesn’t send the same search twice', async () => {
    const { shop, asked, sent } = await setUp();
    const { store } = await shop.search(' one & game ');
    expect(store!.games.map(({ id }) => id)).toEqual(['test-game-one']);
    expect(asked().some((address) => address.includes('term=one & game&cc=gb'))).toBe(true);
    // Epic can't be searched, so it isn't asked.
    expect(asked().some((address) => address.includes('epicgames'))).toBe(false);
    sent.mockClear();
    await shop.search('One and Game');
    expect(sent).not.toHaveBeenCalled();
  });

  it('leaves out results that don’t have the words in their name', async () => {
    const { shop } = await setUp();
    expect(await shop.search('forza')).toMatchObject({ ok: true, store: null });
  });
});

describe('pictures', () => {
  it('downloads one the first time it is shown, then uses the saved copy, even Offline', async () => {
    const { shop, sent, gate } = await setUp();
    const cover = (await shop.load(false)).store!.games.find(({ id }) => id === 'costs-nothing')!.cover!;
    sent.mockClear();
    const files = await Promise.all([shop.pictureFile(cover), shop.pictureFile(cover)]);
    expect(existsSync(files[0]!)).toBe(true);
    expect(sent.mock.calls.map(([url]) => url.href)).toEqual(['https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/18/abc/header.jpg?t=1']);
    gate.setOnline(false);
    expect(await shop.pictureFile(cover)).toBe(files[0]);
  });

  it('downloads many without getting stuck, and skips anything that isn’t a picture', async () => {
    const items = Array.from({ length: 30 }, (_, i) => steamItem(i + 1, `Many ${i + 1}`, 100));
    const { shop } = await setUp((url) => {
      if (url.hostname === 'api.steampowered.com') return Response.json({ response: { store_items: items } });
      return url.hostname.endsWith('steamstatic.com') && url.pathname.includes('/7/') ? new Response('<svg/>') : answer(url);
    });
    const { store } = await shop.load(false);
    const files = await Promise.all(store!.games.filter(({ id }) => id.startsWith('many')).map(({ cover }) => shop.pictureFile(cover!)));
    expect(files.filter(Boolean)).toHaveLength(29);
  });
});

describe('buying', () => {
  it('only opens a page the store itself listed', async () => {
    const { shop, opened, db } = await setUp();
    await shop.load(false);
    expect((await shop.buy('test-game-one', 'steam')).ok).toBe(true);
    expect((await shop.buy('test-game-one', 'gog')).ok).toBe(true);
    expect((await shop.buy('test-game-one', 'epic')).ok).toBe(false);
    expect((await shop.buy('constructor', 'steam')).ok).toBe(false);
    db.exec("UPDATE price SET page = 'https://elsewhere.example/' WHERE store = 'steam'");
    expect((await shop.buy('test-game-one', 'steam')).ok).toBe(false);
    expect(opened).toEqual(['https://store.steampowered.com/app/11/', 'https://www.gog.com/en/game/one']);
  });
});

describe('reading values', () => {
  it('only accepts sensible prices in pounds', () => {
    expect(pence('14.99', 'GBP', 'pounds')).toBe(1499);
    expect(pence(1999, 'GBP', 'pence')).toBe(1999);
    for (const [amount, currency] of [['14.99', 'USD'], ['', 'GBP'], [null, 'GBP'], [-1, 'GBP'], ['x', 'GBP'], [1e9, 'GBP']]) expect(pence(amount, currency, 'pence')).toBeNull();
  });
  it('only accepts secure addresses on the store’s sites', () => {
    expect(addressOn('//a.gog.com/x', ['gog.com'], true)).toBe('https://a.gog.com/x');
    for (const bad of ['http://gog.com/', 'https://evilgog.com/', 'https://gog.com.evil.example/', 'https://user@gog.com/', 'javascript:alert(1)', 'nonsense']) expect(addressOn(bad, ['gog.com'], true)).toBeNull();
  });
  it('matches names carefully', () => {
    expect(sameName('Tést Game®: One')).toBe(sameName('test game one'));
    expect(sameName('Test Game 2')).not.toBe(sameName('Test Game'));
    for (const name of ['Test Game Standard Edition', 'Test Game - Standard Edition', 'Test Game™ (PC)', 'Test Game (Windows)']) expect(sameName(name)).toBe('test game');
    expect(sameName('Test Game Deluxe Edition')).toBe('test game deluxe edition');
    expect(sameName('Standard Edition')).toBe('standard edition');
    expect(sameName('Test Game Deluxe')).not.toBe(sameName('Test Game'));
  });
  it('never gives out a file outside its own folder', async () => {
    const { shop } = await setUp();
    for (const bad of ['aether-art://shop/../../secret', 'aether-art://shop/', 'aether-art://steam/11/cover', 'nonsense']) expect(await shop.pictureFile(bad)).toBeNull();
  });
});

it('shows repeated connections as one line with a count', () => {
  const entry = { at: '2026-12-24T12:00:10Z', reason: 'Downloaded game pictures', address: 'a.example', failed: false };
  expect(groupActivity([{ ...entry, id: 3 }, { ...entry, id: 2, address: 'b.example' }, { ...entry, id: 1 }])).toMatchObject([{ id: 3, times: 2 }, { id: 2, times: 1 }]);
});

describe('a game’s own page', () => {
  const steamAbout = {
    response: {
      store_items: [
        {
          basic_info: { short_description: 'Short &amp; sweet.', developers: [{ name: 'A Maker' }, { name: 7 }], publishers: [{ name: 'A Seller' }] },
          full_description_bbcode: '[h2]More[/h2][list][*]One[*]Two[/list][img src="x.jpg"][/img]<script>bad()</script>',
          release: { steam_release_date: 1691074826 },
          reviews: { summary_filtered: { percent_positive: 96, review_count: 10 } },
          assets: { asset_url_format: 'steam/apps/11/${FILENAME}?t=1', library_hero: 'hero.jpg' },
          screenshots: { all_ages_screenshots: [{ filename: 'steam/apps/11/ss_1.jpg?t=1' }, { filename: null }], mature_content_screenshots: [{ filename: 'steam/apps/11/ss_2.jpg' }] },
        },
      ],
    },
  };
  const isAbout = (url: URL) => url.href.includes('include_full_description');

  it('shows what the first store says, and saves it for a week', async () => {
    const { shop, asked, clock, gate, sent } = await setUp((url) => (isAbout(url) ? Response.json(steamAbout) : answer(url)));
    await shop.load(false);
    sent.mockClear();
    const page = await shop.page('test-game-one');
    expect(page).toMatchObject({ from: 'steam', description: 'Short & sweet.\n\nMore\n• One\n• Two', developers: ['A Maker'], publishers: ['A Seller'], reviews: { percent: 96, count: 10 }, problem: null });
    expect(page.released).toBe('2023-08-03T15:00:26.000Z');
    expect(page.screenshots).toHaveLength(1);
    expect(asked()).toHaveLength(1);
    await shop.pictureFile(page.screenshots[0]!);
    expect(asked()[1]).toBe('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/11/ss_1.600x338.jpg?t=1');

    await shop.page('test-game-one');
    expect(sent).toHaveBeenCalledTimes(2);
    clock.now += KEEP_ABOUT_FOR;
    await shop.page('test-game-one');
    expect(sent).toHaveBeenCalledTimes(3);
    clock.now += KEEP_ABOUT_FOR;
    gate.setOnline(false);
    expect((await shop.page('test-game-one')).description).toContain('Short');
    expect(sent).toHaveBeenCalledTimes(3);
  });

  it('tries the next store, and says plainly when there is no description', async () => {
    const { shop, gate } = await setUp();
    await shop.load(false);
    expect(await shop.page('test-game-one')).toMatchObject({ description: null, problem: 'Steam, GOG and Xbox don’t give a description of this game.' });
    expect((await shop.page('free-thing')).problem).toBe('Epic doesn’t give a description of this game.');
    gate.setOnline(false);
    expect((await shop.page('costs-nothing')).problem).toContain('Aether is Offline');
    expect((await shop.page('no-such-game')).problem).toContain('can’t find this game');
  });

  it('uses another store’s words when one can’t be reached', async () => {
    const { shop } = await setUp((url) => {
      if (isAbout(url)) return new Response('', { status: 500 });
      if (url.hostname === 'api.gog.com') return Response.json({ description: '<p>From <b>GOG</b></p>', _embedded: { product: { globalReleaseDate: '1999-06-01T00:00:00+02:00' }, developers: [{ name: 'A Maker' }] }, _links: { backgroundImage: { href: 'https://evil.example/x.jpg' } } });
      return answer(url);
    });
    await shop.load(false);
    expect(await shop.page('test-game-one')).toMatchObject({ from: 'gog', description: 'From GOG', developers: ['A Maker'], released: '1999-06-01T00:00:00.000Z', hero: null, problem: null });
  });

  it('asks only the missing stores whether they sell it, once, and only keeps the same game', async () => {
    const found = { ...gog, products: [{ ...gog.products[0], id: '31', title: 'Costs Nothing' }, { ...gog.products[0], id: '32', title: 'Costs Nothing 2' }] };
    const { shop, asked, sent } = await setUp((url) => (url.href.includes('like:Costs') ? Response.json(found) : answer(url)));
    await shop.load(false);
    sent.mockClear();
    const { store } = await shop.elsewhere('costs-nothing');
    expect(store!.games.find(({ id }) => id === 'costs-nothing')!.prices.map((price) => price.store)).toEqual(['steam', 'gog']);
    expect(store!.games.some(({ name }) => name === 'Costs Nothing 2')).toBe(false);
    expect(asked().some((address) => address.includes('steampowered'))).toBe(false);
    const { length } = asked();
    await shop.elsewhere('costs-nothing');
    expect(asked()).toHaveLength(length);
  });

  it('turns a store’s styling into plain text', () => {
    expect(plain('<h4>Title</h4><p>One<br>two&nbsp;three</p><ul><li>a</li><li>b</li></ul><img src="x">')).toBe('Title\n\nOne\ntwo three\n• a\n• b');
    expect(plain('A [redacted] file &unknown; &#8211;')).toBe('A [redacted] file &unknown; –');
    expect(plain('[img src="x"][/img]')).toBeNull();
    expect(released('0001-01-01T00:00:00Z')).toBeNull();
    expect(released('2022-11-14T18:00:00.0000000Z')).toBe('2022-11-14T18:00:00.000Z');
    expect(released(null)).toBeNull();
  });
});
