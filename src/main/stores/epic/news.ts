import { endDate, firstFew, reduced, type SaleFeed } from '../../news/feed.js';
import { field, list, pence, text } from '../../shop/feed.js';
import { epicFeed, epicOffer, FREE_GAMES } from './shop.js';

const FRONT_PAGE = 'https://store-site-backend-static.ak.epicgames.com/storefrontLayout?locale=en-GB&country=GB';
// The rest are extras, such as costumes.
const GAMES = ['BASE_GAME', 'EDITION', 'BUNDLE'];
/** Epic puts the sale's name after each free game it is keeping secret, such as "Mystery Game 3 - Holiday Sale 2026". */
const SECRET_GAME = /^Mystery Game \d{1,3} [-–] ([\p{L}\p{N}][\p{L}\p{N} &’'-]{1,40} Sale(?: \d{4})?)$/u;

/** The public files behind Epic's front page, which don't turn programs away as its catalogue does. */
export const epicNews: SaleFeed = {
  id: 'epic',
  page: 'https://store.epicgames.com/en-US/sales-and-specials',
  pageHosts: epicFeed.pageHosts,
  pictureHosts: epicFeed.pictureHosts,

  async get(ask) {
    const parts = list(await ask(FRONT_PAGE), 'data', 'Storefront', 'storefrontModulesPaginated', 'modules');
    if (!parts.length) throw new Error('Nothing Aether could read.');
    const discounts = parts.find((part) => field(part, 'id') === 'games-on-sale');
    const games = list(discounts, 'offers').map((one) => {
      const item = field(one, 'offer');
      if (!GAMES.includes(text(item, 'offerType') ?? '')) return null;
      const total = field(item, 'price', 'totalPrice');
      const dates = list(item, 'price', 'lineOffers').flatMap((line) => list(line, 'appliedRules')).flatMap((rule) => endDate(field(rule, 'endDate')) ?? []);
      return reduced(epicOffer(item), pence(field(total, 'originalPrice'), field(total, 'currencyCode'), 'pence'), dates.toSorted()[0] ?? null);
    });
    const free = await ask(FREE_GAMES).catch(() => null);
    const name = list(free, 'data', 'Catalog', 'searchStore', 'elements').flatMap((item) => SECRET_GAME.exec(text(item, 'title') ?? '')?.[1] ?? [])[0] ?? null;
    return { name, banner: null, count: null, games: firstFew(games) };
  },
};
