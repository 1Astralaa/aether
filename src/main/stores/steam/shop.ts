import { field, list, once, pence, text, type Offer, type StoreFeed } from '../../shop/feed.js';

const SITE = 'https://store.steampowered.com';
const UK = 'cc=gb&l=english';

// Steam lists its own hardware and soundtracks alongside games without marking them, so only the names tell them apart.
const NOT_A_GAME = /^Steam (Machine|Frame|Controller|Deck)\b|\bSoundtrack$/i;

function offer(id: unknown, name: string | null, price: number | null, picture: string | null): Offer | null {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || !name || NOT_A_GAME.test(name) || price === null) return null;
  return { storeId: String(id), name, pence: price, page: `${SITE}/app/${id}/`, picture };
}

/** The unofficial addresses Steam's own store pages use. No sign-in or key. */
export const steamFeed: StoreFeed = {
  id: 'steam',
  pageHosts: ['store.steampowered.com'],
  pictureHosts: ['steamstatic.com'],

  async featured(ask) {
    const answer = await ask(`${SITE}/api/featuredcategories?${UK}`);
    const items = ['top_sellers', 'specials', 'new_releases'].flatMap((section) => list(answer, section, 'items'));
    return once(
      items
        // Type 0 is a single game. The others are packs, which have a different kind of page.
        .filter((item) => field(item, 'type') === 0)
        .map((item) =>
          offer(field(item, 'id'), text(item, 'name'), pence(field(item, 'final_price'), field(item, 'currency'), 'pence'), text(item, 'header_image') ?? text(item, 'large_capsule_image')),
        ),
    );
  },

  async search(ask, words) {
    const answer = await ask(`${SITE}/api/storesearch/?term=${encodeURIComponent(words)}&${UK}`);
    return once(
      list(answer, 'items')
        .filter((item) => field(item, 'type') === 'app')
        // A game with no price is free or not out yet, and Steam doesn't say which here, so it is left out.
        .map((item) => offer(field(item, 'id'), text(item, 'name'), pence(field(item, 'price', 'final'), field(item, 'price', 'currency'), 'pence'), text(item, 'tiny_image'))),
    );
  },
};
