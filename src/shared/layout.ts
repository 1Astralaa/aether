/** The rows Home can show. */
export type HomeRowId = 'last' | 'stores' | 'library' | 'favourites' | 'news' | 'most' | 'unplayed' | 'apps';

export interface HomeRowChoice {
  row: HomeRowId;
  show: boolean;
}

export interface HomeLayout {
  greeting: boolean;
  /** Every row once, in the order they show. */
  rows: HomeRowChoice[];
}

export type LibraryStyle = 'covers' | 'list';
export type CoverSize = 'small' | 'medium' | 'large';
export type SortId = 'recent' | 'most' | 'name' | 'size';

/** What a game says under its name. */
export interface GameLines {
  playtime: boolean;
  stores: boolean;
  accounts: boolean;
}

export interface LibraryLayout extends GameLines {
  style: LibraryStyle;
  /** Only used for covers. */
  size: CoverSize;
  sort: SortId;
}

/** How the owner has arranged Home and the Library. */
export interface Layout {
  home: HomeLayout;
  library: LibraryLayout;
}

/** The same as in src-tauri/core/src/shared.rs. */
export const DEFAULT_LAYOUT: Layout = {
  home: {
    greeting: true,
    rows: [
      { row: 'last', show: true },
      { row: 'stores', show: true },
      { row: 'library', show: true },
      { row: 'favourites', show: false },
      { row: 'news', show: true },
      { row: 'most', show: false },
      { row: 'unplayed', show: false },
      { row: 'apps', show: false },
    ],
  },
  library: { style: 'covers', size: 'medium', sort: 'recent', playtime: true, stores: true, accounts: true },
};
