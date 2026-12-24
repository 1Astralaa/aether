import { field, list, once, pence, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const CATALOGUE = 'https://displaycatalog.mp.microsoft.com/v7.0';
const UK = 'market=GB&languages=en-GB';
const ID = /^[A-Z0-9]{12}$/;
const MOST = 10;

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

/** The unofficial catalogue behind Microsoft's store pages. No sign-in or key. It has no list of what's popular, only search. */
export const xboxFeed: StoreFeed = {
  id: 'xbox',
  pageHosts: ['www.xbox.com'],
  pictureHosts: ['s-microsoft.com'],
  featured: null,

  async search(ask, words) {
    const found = await ask(`${CATALOGUE}/productFamilies/autosuggest?${UK}&platformdependencyname=windows.desktop&productFamilyNames=Games&query=${encodeURIComponent(words)}`);
    const ids = list(found, 'Results')
      .flatMap((family) => list(family, 'Products'))
      .map((product) => text(product, 'ProductId')?.toUpperCase())
      .filter((id) => id !== undefined && ID.test(id));
    if (!ids.length) return [];
    return once(list(await ask(`${CATALOGUE}/products?${UK}&bigIds=${[...new Set(ids)].slice(0, MOST).join(',')}`), 'Products').map(offer));
  },
};
