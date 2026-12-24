import { endDate, firstFew, MOST_GAMES, reduced, type Reduced, type SaleFeed } from '../../news/feed.js';
import { findProducts, PAGE, pcSale, xboxFeed, xboxOffer } from './shop.js';

/** Each page is two requests, so this keeps the number small. */
const MOST_PAGES = 3;

/** The same catalogue as the Store. It can't be asked for reduced games, so this looks through the most popular ones. */
export const xboxNews: SaleFeed = {
  id: 'xbox',
  page: 'https://www.xbox.com/en-GB/promotions/sales/sales-and-specials',
  pageHosts: xboxFeed.pageHosts,
  pictureHosts: xboxFeed.pictureHosts,

  async get(ask) {
    let games: Reduced[] = [];
    for (let page = 0; page < MOST_PAGES && games.length < MOST_GAMES; page++) {
      const { products, more } = await findProducts(ask, `$skip=${page * PAGE}`);
      if (!products.length && page === 0) throw new Error('Nothing Aether could read.');
      games = firstFew([
        ...games,
        ...products.map((product) => {
          const sale = pcSale(product);
          return sale && reduced(xboxOffer(product), sale.was, endDate(sale.ends));
        }),
      ]);
      if (!more) break;
    }
    return { name: null, banner: null, count: null, games };
  },
};
