export type PageId = 'home' | 'library' | 'store' | 'settings' | 'themes' | 'changelog';

export const PAGES: Record<PageId, { title: string; notReady?: string }> = {
  home: { title: 'Home' },
  library: { title: 'Library' },
  store: { title: 'Store' },
  settings: { title: 'Settings' },
  themes: { title: 'Themes' },
  changelog: { title: 'Changelog', notReady: 'No versions are finished yet. Each one will be listed here.' },
};
