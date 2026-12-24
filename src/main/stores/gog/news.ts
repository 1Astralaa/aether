import { firstFew, reduced, wholeNumber, type SaleFeed } from '../../news/feed.js';
import { field, list, pence } from '../../shop/feed.js';
import { CATALOGUE, gogFeed, gogOffer } from './shop.js';

/** The same catalogue as the Store, with only reduced games. It doesn't name the sale or say when prices end. */
export const gogNews: SaleFeed = {
  id: 'gog',
  page: 'https://www.gog.com/en/games?discounted=true',
  pageHosts: gogFeed.pageHosts,
  pictureHosts: gogFeed.pictureHosts,

  async get(ask) {
    const answer = await ask(`${CATALOGUE}&limit=20&page=1&productType=in:game&discounted=eq:true&order=desc:trending`);
    const count = wholeNumber(field(answer, 'productCount'));
    if (count === null) throw new Error('Nothing Aether could read.');
    const games = list(answer, 'products').map((item) => {
      const usual = field(item, 'price', 'baseMoney');
      return reduced(gogOffer(item), pence(field(usual, 'amount'), field(usual, 'currency'), 'pounds'), null);
    });
    return { name: null, banner: null, count, games: firstFew(games) };
  },
};
