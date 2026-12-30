import { DEFAULT_LAYOUT, type CoverSize, type HomeLayout, type HomeRowId, type LibraryLayout, type LibraryStyle } from '../../shared/layout';

export const ROW_NAMES: Record<HomeRowId, string> = {
  last: 'Last played',
  stores: 'From the stores',
  library: 'From your library',
  favourites: 'Favourites',
  news: 'News about your games',
  most: 'Most played',
  unplayed: 'Not played yet',
  apps: 'Your apps',
};

export const STYLE_NAMES: Record<LibraryStyle, string> = { covers: 'Covers', list: 'List' };
export const SIZE_NAMES: Record<CoverSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

/** Moves a row up or down past the next one. At the end it stays where it is. */
export function moveRow(home: HomeLayout, row: HomeRowId, by: 1 | -1): HomeLayout {
  const from = home.rows.findIndex((choice) => choice.row === row);
  const other = home.rows[from + by];
  const moving = home.rows[from];
  if (!moving || !other) return home;
  return { ...home, rows: home.rows.map((choice) => (choice === moving ? other : choice === other ? moving : choice)) };
}

export function showRow(home: HomeLayout, row: HomeRowId, show: boolean): HomeLayout {
  return { ...home, rows: home.rows.map((choice) => (choice.row === row ? { row, show } : choice)) };
}

/** Whether Home shows a row, so that Aether only asks for what it needs. */
export const showsRow = (home: HomeLayout, row: HomeRowId) => home.rows.some((choice) => choice.row === row && choice.show);

/** Back to how it looked at first. The order of the games isn't part of that. */
export const resetLibrary = ({ sort }: LibraryLayout): LibraryLayout => ({ ...DEFAULT_LAYOUT.library, sort });
