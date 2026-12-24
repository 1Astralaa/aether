import { addressOn, field, list, once, pence, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const PAGES = ['www.gog.com'];
const CATALOGUE = 'https://catalog.gog.com/v1/catalog?limit=30&systems=in:windows&countryCode=GB&currencyCode=GBP&locale=en-US';

function offers(answer: unknown): Offer[] {
  return once(
    list(answer, 'products').map((item) => {
      const id = text(item, 'id');
      const name = text(item, 'title');
      const price = pence(field(item, 'price', 'finalMoney', 'amount'), field(item, 'price', 'finalMoney', 'currency'), 'pounds');
      const page = addressOn(text(item, 'storeLink'), PAGES);
      return id && name && price !== null && page ? { storeId: id, name, pence: price, page, picture: text(item, 'coverHorizontal') } : null;
    }),
  );
}

/** The unofficial address GOG's own catalogue page uses. No sign-in or key. */
export const gogFeed: StoreFeed = {
  id: 'gog',
  pageHosts: PAGES,
  pictureHosts: ['gog-statics.com', 'gog.com'],
  featured: async (ask) => offers(await ask(`${CATALOGUE}&productType=in:game&order=desc:trending`)),
  // Some games are only sold as a pack, with their extras included.
  search: async (ask, words) => offers(await ask(`${CATALOGUE}&productType=in:game,pack&order=desc:score&query=like:${encodeURIComponent(words)}`)),
};
