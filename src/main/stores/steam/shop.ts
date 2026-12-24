import { field, list, once, pence, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const PICTURES = 'https://shared.akamai.steamstatic.com/store_item_assets/';
const PAGE = 50;
const UK = { language: 'english', country_code: 'GB' };

// Steam lists its own hardware and soundtracks alongside games without marking them, so only the names tell them apart.
const NOT_A_GAME = /^Steam (Machine|Frame|Controller|Deck)\b|\bSoundtrack$/i;
// Steam's own marks for adults-only and mostly sexual games. Its store hides these from anyone signed out, so Aether does too.
const ADULT = [3, 4];

const address = (service: string, input: unknown) => `https://api.steampowered.com/${service}/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`;

function offer(item: unknown): Offer | null {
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

const offers = (answer: unknown) => once(list(answer, 'response', 'store_items').map(offer));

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
};
