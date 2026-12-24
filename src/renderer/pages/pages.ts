export type PageId = 'home' | 'library' | 'store' | 'settings' | 'themes' | 'changelog' | 'downloads';

export const PAGES: Record<PageId, { title: string }> = {
  home: { title: 'Home' },
  library: { title: 'Library' },
  store: { title: 'Store' },
  settings: { title: 'Settings' },
  themes: { title: 'Themes' },
  changelog: { title: 'Changelog' },
  downloads: { title: 'Downloads' },
};
