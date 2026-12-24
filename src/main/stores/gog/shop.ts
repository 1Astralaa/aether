import { addressOn, field, list, names, once, pence, plain, released, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const PAGES = ['www.gog.com'];
export const CATALOGUE = 'https://catalog.gog.com/v1/catalog?systems=in:windows&countryCode=GB&currencyCode=GBP&locale=en-US';

/** The originals can be over 2 MB, so ask for the size GOG's own pages use. */
const smallPicture = (address: string | null) => address?.replace(/\.(png|jpg|webp)$/, '_product_tile_398_2x.webp') ?? null;

export function gogOffer(item: unknown): Offer | null {
  const id = text(item, 'id');
  const name = text(item, 'title');
  const price = pence(field(item, 'price', 'finalMoney', 'amount'), field(item, 'price', 'finalMoney', 'currency'), 'pounds');
  const page = addressOn(text(item, 'storeLink'), PAGES);
  return id && name && price !== null && page ? { storeId: id, name, pence: price, page, picture: smallPicture(text(item, 'coverHorizontal')) } : null;
}

const offers = (answer: unknown) => once(list(answer, 'products').map(gogOffer));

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

  async about(ask, storeId) {
    const game = await ask(`https://api.gog.com/v2/games/${encodeURIComponent(storeId)}?locale=en-US`);
    const people = (kind: string) => list(game, '_embedded', kind).map((one) => field(one, 'name'));
    const wide = text(game, '_links', 'galaxyBackgroundImage', 'href') ?? text(game, '_links', 'backgroundImage', 'href');
    return {
      description: plain(text(game, 'overview')) ?? plain(text(game, 'description')),
      developers: names(people('developers')),
      publishers: names([field(game, '_embedded', 'publisher', 'name')]),
      // Only the day counts. The rest is midnight in Poland, which is still the day before in the UK.
      released: released(text(game, '_embedded', 'product', 'globalReleaseDate')?.slice(0, 10)),
      reviews: null,
      hero: wide,
      screenshots: names(list(game, '_embedded', 'screenshots').map((one) => field(one, '_links', 'self', 'href'))).map((address) => address.replace('{formatter}', 'product_card_screenshot_748')),
    };
  },
};
