import type { GamePost, LibraryGame } from '../../shared/home';
import { postLabels } from '../lib/game-news';
import { dayName } from '../lib/home';
import { Cover } from './Cover';

interface Props {
  post: GamePost;
  game: LibraryGame;
  now: Date;
  open: () => void;
}

/** Something a game's makers have posted. Selecting it opens it in the owner's browser. */
export function PostCard({ post, game, now, open }: Props) {
  return (
    <li>
      <button type="button" className="store-card post-card" onClick={open}>
        <Cover src={post.picture ?? game.hero ?? game.cover} name={game.name} />
        <span className="post-text">
          <span className="post-labels">
            {postLabels(post).map((label) => (
              <span key={label} className="card-badge">
                {label}
              </span>
            ))}
          </span>
          <span className="card-name">{post.title}</span>
          <span className="card-quiet">
            {game.name}, <time dateTime={post.at}>{dayName(post.at, now)}</time>
          </span>
          {post.summary && <span className="card-quiet post-summary">{post.summary}</span>}
          <span className="unseen">Opens in your browser</span>
        </span>
      </button>
    </li>
  );
}
