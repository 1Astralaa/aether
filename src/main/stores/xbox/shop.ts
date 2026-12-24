import { type Ask, field, list, names, once, pence, plain, released, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const CATALOGUE = 'https://displaycatalog.mp.microsoft.com/v7.0';
const UK = 'market=GB&languages=en-GB';
const ID = /^[A-Z0-9]{12}$/;
const PAGE = 25;

/** The price to buy the full game on a PC. Leaves out trials, Game Pass and console-only copies. */
function pcPrice(product: unknown): number | null {
  const prices = list(product, 'DisplaySkuAvailabilities')
    .filter((sku) => field(sku, 'Sku', 'SkuType') === 'full')
    .flatMap((sku) => list(sku, 'Availabilities'))
    .filter(
      (sale) =>
        list(sale, 'Actions').includes('Purchase') &&
        // One that needs a membership isn't a price everyone can pay.
        !field(sale, 'Remediations') &&
        list(sale, 'Conditions', 'ClientConditions', 'AllowedPlatforms').some((platform) => field(platform, 'PlatformName') === 'Windows.Desktop'),
    )
    .map((sale) => pence(field(sale, 'OrderManagementData', 'Price', 'ListPrice'), field(sale, 'OrderManagementData', 'Price', 'CurrencyCode'), 'pounds'))
    .filter((price) => price !== null);
  return prices.length ? Math.min(...prices) : null;
}

function offer(product: unknown): Offer | null {
  // Anything else is an extra for a game, such as a car or a costume.
  if (field(product, 'ProductKind') !== 'Game') return null;
  const id = text(product, 'ProductId');
  const about = field(product, 'LocalizedProperties', 0);
  const name = text(about, 'ProductTitle');
  const price = pcPrice(product);
  if (!id || !ID.test(id) || !name || price === null) return null;
  const pictures = list(about, 'Images');
  const wide = ['TitledHeroArt', 'SuperHeroArt', 'BoxArt'].map((use) => pictures.find((picture) => field(picture, 'ImagePurpose') === use)).find(Boolean);
  const address = text(wide, 'Uri');
  // The originals are several thousand dots wide, so ask for a small one.
  return { storeId: id, name, pence: price, page: `https://www.xbox.com/en-GB/games/store/game/${id}`, picture: address && `${address}?w=460&h=259&mode=scale&format=jpg` };
}

/** The list only has names, so prices need a second request. */
async function find(ask: Ask, query: string) {
  const found = await ask(`${CATALOGUE}/productFamilies/Games/products?${UK}&platformdependencyname=windows.desktop&$top=${PAGE}&${query}`);
  const ids = list(found, 'ProductIds').filter((id) => typeof id === 'string' && ID.test(id));
  const products = ids.length ? await ask(`${CATALOGUE}/products?${UK}&bigIds=${ids.slice(0, PAGE).join(',')}`) : null;
  return { offers: once(list(products, 'Products').map(offer)), more: field(found, 'HasMorePages') === true };
}

/** The unofficial catalogue behind Microsoft's store pages. No sign-in or key. Its list stops after about 2,000 games. */
export const xboxFeed: StoreFeed = {
  id: 'xbox',
  pageHosts: ['www.xbox.com'],
  pictureHosts: ['s-microsoft.com'],
  browse: (ask, page) => find(ask, `$skip=${page * PAGE}`),
  search: async (ask, words) => (await find(ask, `query=${encodeURIComponent(words)}`)).offers,

  async about(ask, storeId) {
    const product = field(await ask(`${CATALOGUE}/products?${UK}&bigIds=${storeId}`), 'Products', 0);
    const about = field(product, 'LocalizedProperties', 0);
    const pictures = (use: string, size: string) =>
      names(list(about, 'Images').filter((picture) => field(picture, 'ImagePurpose') === use).map((picture) => field(picture, 'Uri'))).map((address) => `${address}?${size}&mode=scale&format=jpg`);
    return {
      description: plain(text(about, 'ProductDescription')) ?? plain(text(about, 'ShortDescription')),
      developers: names([field(about, 'DeveloperName')]),
      publishers: names([field(about, 'PublisherName')]),
      released: released(field(product, 'MarketProperties', 0, 'OriginalReleaseDate')),
      reviews: null,
      hero: [...pictures('SuperHeroArt', 'w=1600&h=900'), ...pictures('TitledHeroArt', 'w=1600&h=900')][0] ?? null,
      screenshots: pictures('Screenshot', 'w=600&h=338'),
    };
  },
};
