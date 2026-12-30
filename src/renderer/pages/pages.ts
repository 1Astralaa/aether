export type PageId = 'home' | 'library' | 'store' | 'wishlist' | 'news' | 'settings' | 'themes' | 'changelog' | 'downloads' | 'recaps';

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
};
