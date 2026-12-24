export type PageId = 'home' | 'library' | 'store' | 'settings' | 'changelog';

export const PAGES: Record<PageId, { title: string; notReady?: string }> = {
  home: { title: 'Home' },
  library: { title: 'Library' },
  store: { title: 'Store' },
  settings: { title: 'Settings' },
  changelog: { title: 'Changelog', notReady: 'No versions are finished yet. Each one will be listed here.' },
};
