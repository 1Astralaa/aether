import { endDate, firstFew, reduced, wholeNumber, type SaleFeed } from '../../news/feed.js';
import { field, list, pence, plain } from '../../shop/feed.js';
import { address, steamFeed, steamOffer, UK } from './shop.js';

const HOME = 'https://store.steampowered.com/?cc=GB&l=english';
/** Steam's own words for a sale on its front page, such as "The Steam Winter Sale is on now". */
const ON_NOW = /^The (Steam [\p{L}\p{N}][\p{L}\p{N} &’'-]{1,40} Sale) is on now\b/u;

/** What the page says about itself to sites that link to it. */
function linkText(page: string, property: string): string | null {
  const found = new RegExp(`<meta property="og:${property}" content="([^"<>]{1,500})"`).exec(page);
  return plain(found?.[1] ?? null);
}

/** The first of a game's discounts to stop. */
function ends(item: unknown): string | null {
  const dates = list(item, 'best_purchase_option', 'active_discounts').flatMap((discount) => endDate(field(discount, 'discount_end_date')) ?? []);
  return dates.toSorted()[0] ?? null;
}

/** The unofficial addresses Steam's own store pages use. No sign-in or key. */
export const steamNews: SaleFeed = {
  id: 'steam',
  page: 'https://store.steampowered.com/specials',
  pageHosts: steamFeed.pageHosts,
  pictureHosts: steamFeed.pictureHosts,

  async get(ask, askPage) {
    const answer = await ask(
      address('IStoreQueryService/Query', {
        query: { start: 0, count: 20, sort: 11, filters: { released_only: true, type_filters: { include_games: true }, price_filters: { min_discount_percent: 1 } } },
        context: UK,
        data_request: { include_assets: true },
      }),
    );
    const count = wholeNumber(field(answer, 'response', 'metadata', 'total_matching_records'));
    if (count === null) throw new Error('Nothing Aether could read.');
    const games = list(answer, 'response', 'store_items').map((item) => {
      const price = field(item, 'best_purchase_option');
      // Steam's own mark for a price that the law doesn't allow to be called a discount.
      if (field(price, 'price_cannot_be_displayed_as_discount') === true) return null;
      // `steamOffer` has already checked that this is in pounds.
      return reduced(steamOffer(item), pence(field(price, 'original_price_in_cents'), 'GBP', 'pence'), ends(item));
    });
    // The prices are still worth showing if the front page can't be read.
    const home = await askPage(HOME).catch(() => '');
    const name = ON_NOW.exec(linkText(home, 'description') ?? '')?.[1] ?? null;
    return { name, banner: name && linkText(home, 'image'), count, games: firstFew(games) };
  },
};
