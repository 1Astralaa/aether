export type PageId = 'home' | 'library' | 'prices' | 'settings' | 'changelog';

export const PAGES: Record<PageId, { title: string; notReady?: string }> = {
  home: { title: 'Home' },
  library: { title: 'Library' },
  prices: { title: 'Prices', notReady: 'Aether can’t check prices yet. You’ll be able to compare Steam, Epic, GOG and Xbox here.' },
  settings: { title: 'Settings' },
  changelog: { title: 'Changelog', notReady: 'No versions are finished yet. Each one will be listed here.' },
};
