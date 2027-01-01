import { DEFAULT_LAYOUT, type CoverSize, type HomeRowId, type LibraryLayout, type LibraryStyle, type ProfileRowId, type RowLayout } from '../../shared/layout';

export const ROW_NAMES: Record<HomeRowId, string> = {
  pinned: 'Pinned',
  last: 'Last played',
  stores: 'From the stores',
  library: 'From your library',
  new: 'New in your library',
  favourites: 'Favourites',
  news: 'News about your games',
  most: 'Most played',
  unplayed: 'Not played yet',
  apps: 'Your apps',
  next: 'Play next',
  games: 'Mini games',
};

export const PROFILE_ROW_NAMES: Record<ProfileRowId, string> = {
  totals: 'Totals',
  week: 'Last 7 days',
  year: 'Play calendar',
  badges: 'Badges',
  platforms: 'Platforms',
  favourites: 'Favourites',
  most: 'Most played',
  finished: 'Every achievement unlocked',
  achievements: 'Achievements',
  top: 'Top 10',
};

export const STYLE_NAMES: Record<LibraryStyle, string> = { covers: 'Covers', list: 'List' };
export const SIZE_NAMES: Record<CoverSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

/** Moves a row up or down past the next one. At the end it stays where it is. */
export function moveRow<Id extends string, Page extends RowLayout<Id>>(page: Page & RowLayout<Id>, row: Id, by: 1 | -1): Page {
  const from = page.rows.findIndex((choice) => choice.row === row);
  const other = page.rows[from + by];
  const moving = page.rows[from];
  if (!moving || !other) return page;
  return { ...page, rows: page.rows.map((choice) => (choice === moving ? other : choice === other ? moving : choice)) };
}

export function showRow<Id extends string, Page extends RowLayout<Id>>(page: Page & RowLayout<Id>, row: Id, show: boolean): Page {
  return { ...page, rows: page.rows.map((choice) => (choice.row === row ? { row, show } : choice)) };
}

/** Whether a page shows a row, so that Aether only asks for what it needs. */
export const showsRow = <Id extends string>(page: RowLayout<Id>, row: Id) => page.rows.some((choice) => choice.row === row && choice.show);

/** Back to how it looked at first. The order of the games and their headings aren't part of that. */
export const resetLibrary = ({ sort, group }: LibraryLayout): LibraryLayout => ({ ...DEFAULT_LAYOUT.library, sort, group });
