export type PageId = 'home' | 'library' | 'store' | 'wishlist' | 'news' | 'settings' | 'changelog' | 'downloads' | 'recaps' | 'suggest' | 'profile' | 'room';

export const PAGES: Record<PageId, { title: string }> = {
  home: { title: 'Home' },
  library: { title: 'Library' },
  store: { title: 'Store' },
  wishlist: { title: 'Wishlist' },
  news: { title: 'News' },
  settings: { title: 'Settings' },
  changelog: { title: 'Changelog' },
  downloads: { title: 'Downloads' },
  recaps: { title: 'Past recaps' },
  suggest: { title: 'What to play' },
  profile: { title: 'Profile' },
  room: { title: 'Nimbus’s room' },
};

/** The button on the profile that opens Nimbus's room. */
export const ROOM_ID = 'nimbus-room';

/** The button on Home and in the Library that opens What to play. */
export const SUGGEST_ID = 'what-to-play';
