import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../src/main/database';
import { ActivityLog } from '../src/main/net/activity';
import { NetworkGate } from '../src/main/net/gate';
import { addressOn, pence } from '../src/main/shop/feed';
import { Pictures } from '../src/main/shop/pictures';
import { sameName, Shop } from '../src/main/shop/shop';
import { epicFeed } from '../src/main/stores/epic/shop';
import { gogFeed } from '../src/main/stores/gog/shop';
import { steamFeed } from '../src/main/stores/steam/shop';
import { xboxFeed } from '../src/main/stores/xbox/shop';
import { groupActivity } from '../src/renderer/lib/settings';
import type { LibraryGame } from '../src/shared/home';
import { newFolder } from './fixtures';

// Made-up answers in the layout each store uses. None of these games are real.

const steam = {
  top_sellers: {
    items: [
      { id: 11, type: 0, name: 'Test Game: One™', final_price: 1999, currency: 'GBP', header_image: 'https://shared.akamai.steamstatic.com/11.jpg' },
      { id: 12, type: 1, name: 'A pack', final_price: 100, currency: 'GBP' },
      { id: 13, type: 0, name: 'In dollars', final_price: 100, currency: 'USD' },
      { id: '14', type: 0, name: 'Bad id', final_price: 100, currency: 'GBP' },
      { id: 16, type: 0, name: 'Steam Machine', final_price: 87900, currency: 'GBP' },
      null,
    ],
  },
  specials: { items: [{ id: 11, type: 0, name: 'Test Game: One™', final_price: 1999, currency: 'GBP' }] },
};
const gog = {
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
      LocalizedProperties: [{ ProductTitle: 'Test game one', Images: [{ ImagePurpose: 'SuperHeroArt', Uri: '//store-images.s-microsoft.com/image/1' }] }],
      DisplaySkuAvailabilities: [
        { Sku: { SkuType: 'trial' }, Availabilities: [sale(0)] },
        { Sku: { SkuType: 'full' }, Availabilities: [sale(24.99), sale(5, { Remediations: [{}] }), sale(0, { Actions: ['License'] }), sale(9, { Conditions: { ClientConditions: { AllowedPlatforms: [{ PlatformName: 'Windows.Xbox' }] } } })] },
      ],
    },
  ],
};
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

function answer({ hostname, pathname }: URL): Response {
  if (hostname === 'store.steampowered.com') return Response.json(pathname.includes('storesearch') ? { items: [{ type: 'app', id: 11, name: 'Test Game: One™', price: { currency: 'GBP', final: 1799 } }, { type: 'app', id: 15, name: 'No price' }, { type: 'app', id: 17, name: 'Test Game Soundtrack', price: { currency: 'GBP', final: 1 } }] } : steam);
  if (hostname === 'catalog.gog.com') return Response.json(gog);
  if (hostname.endsWith('.epicgames.com')) return Response.json(epic);
  if (pathname.includes('autosuggest')) return Response.json({ Results: [{ Products: [{ ProductId: 'abcdefgh1234' }, { ProductId: 'bad' }] }] });
  if (hostname === 'displaycatalog.mp.microsoft.com') return Response.json(xboxProducts);
  return new Response(JPEG);
}

async function setUp(send: (url: URL) => Response | Promise<Response> = answer, db = openDatabase(':memory:'), library: LibraryGame[] = []) {
  const activity = new ActivityLog(db);
  const sent = vi.fn(async (url: URL) => send(url));
  const gate = new NetworkGate(activity, sent);
  const folder = await newFolder();
  const opened: string[] = [];
  const shop = new Shop(db, gate, [steamFeed, epicFeed, gogFeed, xboxFeed], new Pictures(folder), async () => library, async (page) => void opened.push(page));
  return { activity, sent, gate, folder, opened, shop, db };
}

describe('checking the stores', () => {
  it('makes no request while Offline', async () => {
    const { shop, sent } = await setUp();
    expect(await shop.check('')).toMatchObject({ ok: false, store: null, message: expect.stringContaining('Offline') });
    expect(sent).not.toHaveBeenCalled();
  });

  it('never connects just to show what was found last time', async () => {
    const { shop, sent, gate } = await setUp();
    gate.setOnline(true);
    await shop.check('');
    sent.mockClear();
    expect((await shop.get())!.games).toHaveLength(2);
    expect(sent).not.toHaveBeenCalled();
  });

  it('puts one game sold by two stores together, and skips anything it can’t read', async () => {
    const { shop, gate, folder } = await setUp();
    gate.setOnline(true);
    const { ok, store } = await shop.check('');
    expect(ok).toBe(true);
    expect(store!.games).toMatchObject([
      { id: 'test-game-one', prices: [{ store: 'steam', pence: 1999 }, { store: 'gog', pence: 1499 }] },
      // Its picture was on a site that isn't Epic's.
      { id: 'free-thing', cover: null, prices: [{ store: 'epic', pence: 0 }] },
    ]);
    const cover = store!.games[0]!.cover!;
    expect(cover).toMatch(/^aether-art:\/\/shop\/[a-f0-9]{40}$/);
    expect(existsSync(shop.pictureFile(cover)!)).toBe(true);
    expect(readdirSync(folder)).toHaveLength(2);
  });

  it('adds what a search finds, using the PC price for Xbox', async () => {
    const { shop, gate, sent } = await setUp();
    gate.setOnline(true);
    const { store } = await shop.check(' one & game ');
    expect(store!.games).toMatchObject([{ prices: [{ store: 'steam', pence: 1799 }, { store: 'gog', pence: 1499 }, { store: 'xbox', pence: 2499 }] }]);
    const asked = sent.mock.calls.map(([url]) => url.href);
    expect(asked.some((href) => href.includes('term=one%20%26%20game&cc=gb'))).toBe(true);
    // Epic can't be searched, so it isn't asked.
    expect(asked.some((href) => href.includes('epicgames'))).toBe(false);
  });

  it('leaves out search results that don’t have the words in their name', async () => {
    const { shop, gate } = await setUp();
    gate.setOnline(true);
    expect(await shop.check('forza')).toMatchObject({ ok: true, store: null, message: 'No prices found for “forza”.' });
  });

  it('keeps going when stores fail, and keeps their earlier prices', async () => {
    let broken = false;
    const { shop, gate } = await setUp((url) => {
      if (broken && url.hostname === 'store.steampowered.com') return new Response('no', { status: 429 });
      if (broken && url.hostname === 'catalog.gog.com') return new Response('<html>');
      return answer(url);
    });
    gate.setOnline(true);
    await shop.check('');
    broken = true;
    const { ok, message, store } = await shop.check('');
    expect(ok).toBe(false);
    expect(message).toContain('Steam couldn’t be checked');
    expect(message).toContain('GOG couldn’t be checked');
    expect(store!.games).toHaveLength(2);
  });

  it('says so when a store sends nothing it can read', async () => {
    const { shop, gate } = await setUp(() => Response.json({ changed: true }));
    gate.setOnline(true);
    const { message, store } = await shop.check('');
    expect(message).toContain('Epic didn’t send any prices Aether could read.');
    expect(store).toBeNull();
  });

  it('stops when switched Offline partway', async () => {
    const { shop, gate } = await setUp(() => {
      gate.setOnline(false);
      throw new Error('stopped');
    });
    gate.setOnline(true);
    expect((await shop.check('')).message).toBe('Aether went Offline, so it stopped checking.');
  });

  it('works without a database, though the gate then refuses to connect', async () => {
    const activity = new ActivityLog(null);
    const gate = new NetworkGate(activity, async (url) => answer(url));
    gate.setOnline(true);
    const shop = new Shop(null, gate, [steamFeed], new Pictures(await newFolder()), async () => [], async () => {});
    expect(await shop.check('')).toMatchObject({ ok: false, store: null });
  });

  it('knows which games the owner already has', async () => {
    const { shop, gate } = await setUp(answer, undefined, [{ name: 'TEST GAME ONE', stores: ['steam'] } as LibraryGame]);
    gate.setOnline(true);
    expect((await shop.check('')).store!.games[0]!.ownedOn).toEqual(['steam']);
  });
});

describe('buying', () => {
  it('only opens a page the store itself listed', async () => {
    const { shop, gate, opened, db } = await setUp();
    gate.setOnline(true);
    await shop.check('');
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
    expect(sameName('Test Game Deluxe')).not.toBe(sameName('Test Game'));
  });
  it('never gives out a file outside its own folder', async () => {
    const { shop } = await setUp();
    for (const bad of ['aether-art://shop/../../secret', 'aether-art://shop/', 'aether-art://steam/11/cover', 'nonsense']) expect(shop.pictureFile(bad)).toBeNull();
  });
});

it('shows repeated connections as one line with a count', () => {
  const entry = { at: '2026-12-24T12:00:10Z', reason: 'Downloaded game pictures', address: 'a.example', failed: false };
  expect(groupActivity([{ ...entry, id: 3 }, { ...entry, id: 2, address: 'b.example' }, { ...entry, id: 1 }])).toMatchObject([{ id: 3, times: 2 }, { id: 2, times: 1 }]);
});
