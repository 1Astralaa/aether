export type PageId = 'home' | 'library' | 'store' | 'wishlist' | 'news' | 'settings' | 'themes' | 'changelog' | 'downloads' | 'recaps' | 'suggest' | 'profile';

export const PAGES: Record<PageId, { title: string }> = {
  home: { title: 'Home' },
  library: { title: 'Library' },
  store: { title: 'Store' },
  wishlist: { title: 'Wishlist' },
  news: { title: 'News' },
  settings: { title: 'Settings' },
  themes: { title: 'Themes' },
  changelog: { title: 'Changelog' },
  downloads: { title: 'Downloads' },
  recaps: { title: 'Past recaps' },
  suggest: { title: 'What to play' },
  profile: { title: 'Profile' },
};

/** The button on Home and in the Library that opens What to play. */
export const SUGGEST_ID = 'what-to-play';
