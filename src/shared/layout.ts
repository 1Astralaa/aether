/** The rows Home can show. */
export type HomeRowId = 'pinned' | 'last' | 'stores' | 'library' | 'new' | 'favourites' | 'news' | 'most' | 'unplayed' | 'apps' | 'next' | 'games';

/** The rows a profile can show. The name and picture are always there. */
export type ProfileRowId = 'totals' | 'week' | 'year' | 'badges' | 'platforms' | 'favourites' | 'most' | 'finished' | 'achievements' | 'top';

/** A page made of rows that the owner can move and hide. */
export interface RowLayout<Id extends string> {
  /** Every row once, in the order they show. */
  rows: { row: Id; show: boolean }[];
}

export interface HomeLayout extends RowLayout<HomeRowId> {
  greeting: boolean;
}

export type ProfileLayout = RowLayout<ProfileRowId>;

export type LibraryStyle = 'covers' | 'list';
export type CoverSize = 'small' | 'medium' | 'large';
/** `rated` is by the owner's own rating, `reverse` is by name from Z to A, and `closest` is by how near every achievement is to being unlocked. */
export type SortId = 'recent' | 'oldest' | 'closest' | 'most' | 'least' | 'name' | 'reverse' | 'size' | 'smallest' | 'rated';

/** The headings the Library is split under. */
export type GroupId = 'none' | 'store' | 'maker' | 'collection';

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
  group: GroupId;
  /** Whether resting the mouse on a cover shows more about its game, here and on other pages. */
  look: boolean;
}

/** How the owner has arranged Home, the Library and their profile. */
export interface Layout {
  home: HomeLayout;
  library: LibraryLayout;
  profile: ProfileLayout;
}

/** The same as in src-tauri/core/src/shared.rs. */
export const DEFAULT_LAYOUT: Layout = {
  home: {
    greeting: true,
    rows: [
      { row: 'pinned', show: true },
      { row: 'last', show: true },
      { row: 'next', show: true },
      { row: 'stores', show: true },
      { row: 'library', show: true },
      { row: 'new', show: true },
      { row: 'favourites', show: false },
      { row: 'news', show: true },
      { row: 'most', show: false },
      { row: 'unplayed', show: false },
      { row: 'apps', show: false },
      { row: 'games', show: true },
    ],
  },
  library: { style: 'covers', size: 'medium', sort: 'recent', group: 'none', look: true, playtime: true, stores: true, accounts: true },
  profile: {
    rows: [
      { row: 'totals', show: true },
      { row: 'top', show: true },
      { row: 'week', show: true },
      { row: 'year', show: true },
      { row: 'badges', show: true },
      { row: 'platforms', show: true },
      { row: 'favourites', show: true },
      { row: 'most', show: true },
      { row: 'finished', show: true },
      { row: 'achievements', show: true },
    ],
  },
};
