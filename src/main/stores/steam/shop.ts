import { field, list, names, once, pence, plain, released, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const PICTURES = 'https://shared.akamai.steamstatic.com/store_item_assets/';
const PAGE = 50;
export const UK = { language: 'english', country_code: 'GB' };

// Steam lists its own hardware and soundtracks alongside games without marking them, so only the names tell them apart.
const NOT_A_GAME = /^Steam (Machine|Frame|Controller|Deck)\b|\bSoundtrack$/i;
// Steam's own marks for adults-only and mostly sexual games. Its store hides these from anyone signed out, so Aether does too.
const ADULT = [3, 4];

export const address = (service: string, input: unknown) => `https://api.steampowered.com/${service}/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`;

export function steamOffer(item: unknown): Offer | null {
  const id = field(item, 'appid');
  const name = text(item, 'name');
  if (field(item, 'type') !== 0 || typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || !name || NOT_A_GAME.test(name)) return null;
  if (list(item, 'content_descriptorids').some((mark) => ADULT.includes(Number(mark)))) return null;
  const sale = field(item, 'best_purchase_option');
  // There is no currency on its own, only a price already written out.
  const inPounds = text(sale, 'formatted_final_price')?.startsWith('£');
  const price = sale ? pence(field(sale, 'final_price_in_cents'), inPounds ? 'GBP' : null, 'pence') : field(item, 'is_free') === true ? 0 : null;
  if (price === null) return null;
  const picture = text(item, 'assets', 'header');
  const folder = text(item, 'assets', 'asset_url_format');
  return {
    storeId: String(id),
    name,
    pence: price,
    page: `https://store.steampowered.com/app/${id}/`,
    picture: picture && folder ? PICTURES + folder.replace('${FILENAME}', () => picture) : null,
  };
}

const offers = (answer: unknown) => once(list(answer, 'response', 'store_items').map(steamOffer));

/** The unofficial addresses Steam's own store pages use. No sign-in or key. */
export const steamFeed: StoreFeed = {
  id: 'steam',
  pageHosts: ['store.steampowered.com'],
  pictureHosts: ['steamstatic.com'],

  async browse(ask, page) {
    const start = page * PAGE;
    const answer = await ask(
      address('IStoreQueryService/Query', {
        // 11 is Steam's own order of popularity.
        query: { start, count: PAGE, sort: 11, filters: { released_only: true, type_filters: { include_games: true } } },
        context: UK,
        data_request: { include_assets: true },
      }),
    );
    return { offers: offers(answer), more: Number(field(answer, 'response', 'metadata', 'total_matching_records')) > start + PAGE };
  },

  async search(ask, words) {
    const found = await ask(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(words)}&cc=gb&l=english`);
    const ids = list(found, 'items')
      .map((item) => field(item, 'id'))
      .filter((id) => typeof id === 'number' && Number.isSafeInteger(id));
    if (!ids.length) return [];
    return offers(await ask(address('IStoreBrowseService/GetItems', { ids: ids.map((appid) => ({ appid })), context: UK, data_request: { include_assets: true } })));
  },

  async about(ask, storeId) {
    const answer = await ask(
      address('IStoreBrowseService/GetItems', {
        ids: [{ appid: Number(storeId) }],
        context: UK,
        data_request: { include_assets: true, include_basic_info: true, include_full_description: true, include_release: true, include_reviews: true, include_screenshots: true },
      }),
    );
    const item = field(answer, 'response', 'store_items', 0);
    const people = (kind: string) => names(list(item, 'basic_info', kind).map((one) => field(one, 'name')));
    const parts = [plain(text(item, 'basic_info', 'short_description')), plain(text(item, 'full_description_bbcode'))];
    const percent = field(item, 'reviews', 'summary_filtered', 'percent_positive');
    const count = field(item, 'reviews', 'summary_filtered', 'review_count');
    const folder = text(item, 'assets', 'asset_url_format');
    const wide = text(item, 'assets', 'library_hero');
    return {
      description: parts.filter(Boolean).join('\n\n') || null,
      developers: people('developers'),
      publishers: people('publishers'),
      released: released(field(item, 'release', 'steam_release_date')),
      reviews: typeof percent === 'number' && percent >= 0 && percent <= 100 && typeof count === 'number' && count > 0 ? { percent, count } : null,
      hero: folder && wide ? PICTURES + folder.replace('${FILENAME}', () => wide) : null,
      // The other list is marked as not for all ages. The originals are large, so ask for a smaller size Steam's own pages use.
      screenshots: names(list(item, 'screenshots', 'all_ages_screenshots').map((one) => field(one, 'filename'))).map((file) => PICTURES + file.replace(/\.jpg(?=\?|$)/, '.600x338.jpg')),
    };
  },
};
