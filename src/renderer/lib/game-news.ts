import type { GameNews, GamePost, LibraryGame } from '../../shared/home';
import { timeLine } from './home';

export const NO_GAME_NEWS: GameNews = { checkedAt: null, posts: [], failed: false };

/** Each post with its game, leaving out any whose game has gone from the library since. */
export function postsToShow(posts: GamePost[], library: LibraryGame[]): { post: GamePost; game: LibraryGame }[] {
  return posts.flatMap((post) => {
    const game = library.find(({ id }) => id === post.gameId);
    return game ? [{ post, game }] : [];
  });
}

/** What kind of post it is, such as "Update" and "Video". */
export function postLabels({ kind, video }: GamePost): string[] {
  const what = { update: 'Update', stream: 'Livestream', news: 'News' }[kind];
  // A video is what matters about ordinary news, so it doesn't need both.
  if (!video) return [what];
  return kind === 'news' ? ['Video'] : [what, 'Video'];
}

/** The line beside the heading. */
export function gameNewsNote({ checkedAt, failed }: GameNews, now: Date): string | undefined {
  if (!checkedAt) return undefined;
  return `${failed ? 'Steam didn’t answer, so some may be missing. Last checked' : 'From Steam, checked'} ${timeLine(checkedAt, now)}. Opens in your browser.`;
}

/** Why there is no news to show. */
export function gameNewsEmpty({ checkedAt, failed }: GameNews, online: boolean, asking: boolean): string {
  if (asking) return 'Checking for news about your games';
  if (!online && !checkedAt) return 'Aether is Offline, so it can’t check for news.';
  if (failed) return 'Steam couldn’t be reached. Press Refresh in about 10 minutes to try again.';
  if (checkedAt) return 'None of your games have posted anything in the last 3 months.';
  return 'News appears here for your Steam games, and for games from other stores that Aether has seen on Steam.';
}
