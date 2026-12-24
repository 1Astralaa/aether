import { addressOn, field, list, once, pence, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const PAGES = ['www.gog.com'];
const CATALOGUE = 'https://catalog.gog.com/v1/catalog?systems=in:windows&countryCode=GB&currencyCode=GBP&locale=en-US';

/** The originals can be over 2 MB, so ask for the size GOG's own pages use. */
const smallPicture = (address: string | null) => address?.replace(/\.(png|jpg|webp)$/, '_product_tile_398_2x.webp') ?? null;

function offers(answer: unknown): Offer[] {
  return once(
    list(answer, 'products').map((item) => {
      const id = text(item, 'id');
      const name = text(item, 'title');
      const price = pence(field(item, 'price', 'finalMoney', 'amount'), field(item, 'price', 'finalMoney', 'currency'), 'pounds');
      const page = addressOn(text(item, 'storeLink'), PAGES);
      return id && name && price !== null && page ? { storeId: id, name, pence: price, page, picture: smallPicture(text(item, 'coverHorizontal')) } : null;
    }),
  );
}

/** The unofficial address GOG's own catalogue page uses. No sign-in or key. */
export const gogFeed: StoreFeed = {
  id: 'gog',
  pageHosts: PAGES,
  pictureHosts: ['gog-statics.com', 'gog.com'],
  async browse(ask, page) {
    const answer = await ask(`${CATALOGUE}&limit=48&page=${page + 1}&productType=in:game&order=desc:trending`);
    return { offers: offers(answer), more: Number(field(answer, 'pages')) > page + 1 };
  },
  // Some games are only sold as a pack, with their extras included.
  search: async (ask, words) => offers(await ask(`${CATALOGUE}&limit=30&productType=in:game,pack&order=desc:score&query=like:${encodeURIComponent(words)}`)),
};
