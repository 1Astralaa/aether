import { field, list, names, once, pence, plain, text, type Offer, type StoreFeed } from '../../shop/feed.js';

export const FREE_GAMES = 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-GB&country=GB&allowCountries=GB';
const SLUG = /^[a-z0-9][a-z0-9-]*$/i;

const small = (address: string | null) => address && `${address}?h=270&resize=1&w=480`;

function slug(item: unknown): string | null {
  const names = [...list(item, 'catalogNs', 'mappings'), ...list(item, 'offerMappings')].map((mapping) => text(mapping, 'pageSlug'));
  names.push(text(item, 'productSlug')?.replace(/\/home$/, '') ?? null);
  return names.find((name) => name && SLUG.test(name)) ?? null;
}

export function epicOffer(item: unknown): Offer | null {
  const id = text(item, 'id');
  const name = text(item, 'title');
  const total = field(item, 'price', 'totalPrice');
  const price = pence(field(total, 'discountPrice'), field(total, 'currencyCode'), 'pence');
  const page = slug(item);
  if (!id || !name || price === null || !page) return null;
  const pictures = list(item, 'keyImages');
  const wide = ['OfferImageWide', 'DieselStoreFrontWide', 'featuredMedia'].map((type) => pictures.find((picture) => field(picture, 'type') === type)).find(Boolean);
  return { storeId: id, name, pence: price, page: `https://store.epicgames.com/en-US/p/${page}`, picture: small(text(wide, 'url')) };
}

/**
 * Epic's list of free games, now and coming up, with their prices.
 * Its full catalogue turns programs away, and Aether doesn't try to get round that, so it can't be searched.
 */
export const epicFeed: StoreFeed = {
  id: 'epic',
  pageHosts: ['store.epicgames.com'],
  pictureHosts: ['epicgames.com'],
  search: null,

  async browse(ask) {
    const answer = await ask(FREE_GAMES);
    const offers = once(list(answer, 'data', 'Catalog', 'searchStore', 'elements').map(epicOffer));
    return { offers, more: false };
  },

  async about(ask, storeId) {
    const item = list(await ask(FREE_GAMES), 'data', 'Catalog', 'searchStore', 'elements').find((one) => field(one, 'id') === storeId);
    const description = plain(text(item, 'description'));
    return {
      // Epic repeats the name when nobody has written a description.
      description: description === text(item, 'title') ? null : description,
      developers: [],
      publishers: names([field(item, 'seller', 'name')]).filter((name) => name !== 'Epic Dev Test Account'),
      released: null,
      reviews: null,
      hero: null,
      screenshots: [],
    };
  },
};
