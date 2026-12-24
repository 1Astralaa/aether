export type PageId = 'home' | 'library' | 'prices' | 'settings' | 'changelog';

export const PAGES: Record<PageId, { title: string; notReady: string }> = {
  home: { title: 'Home', notReady: '' },
  library: { title: 'Library', notReady: 'Aether can’t look for games on this PC yet. All your games will be here once it can.' },
  prices: { title: 'Prices', notReady: 'Aether can’t check prices yet. You’ll be able to compare Steam, Epic, GOG and Xbox here.' },
  settings: { title: 'Settings', notReady: 'There’s nothing to change yet. Your stores, themes and connection list will be here.' },
  changelog: { title: 'Changelog', notReady: 'No versions are finished yet. Each one will be listed here.' },
};
