import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GamePost, LibraryGame, PostPage, PostPart } from '../../shared/home';
import { PostLabels } from '../components/PostCard';
import { dayName } from '../lib/home';

interface Props {
  post: GamePost;
  game: LibraryGame;
  now: Date;
  online: boolean;
  load: (postId: string) => Promise<PostPage | null>;
  back: () => void;
  openGame: () => void;
  /** Opens the post on Steam's site. */
  openOnSteam: () => void;
  openLink: (link: number) => void;
}

/** Something a game's makers have posted, to read here. */
export function Post({ post, game, now, online, load, back, openGame, openOnSteam, openLink }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  // Tells a screen reader that the page changed, and starts keyboard use from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const [page, setPage] = useState<PostPage | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    load(post.id).then(
      (found) => current && (found ? setPage(found) : setFailed(true)),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [post.id, load]);

  const missing = failed || page?.parts.length === 0;
  return (
    <main className="post">
      <button type="button" className="button" onClick={back}>
        Back
      </button>
      <div className="post-head">
        <PostLabels post={post} />
        <h1 ref={title} tabIndex={-1}>
          {post.title}
        </h1>
        <p>
          <button type="button" className="post-link" onClick={openGame}>
            {game.name}
          </button>
          , <time dateTime={post.at}>{dayName(post.at, now)}</time>
        </p>
      </div>
      {page && (
        <div className="post-body">
          <Parts parts={page.parts} openLink={openLink} openOnSteam={openOnSteam} />
        </div>
      )}
      <div role="status">{missing && <p>{post.summary ? `${post.summary} ` : ''}Aether hasn’t saved the rest of this post. Open it on Steam to read it all.</p>}</div>
      <div className="post-end">
        {page?.leftOut && <p>Some pictures in this post aren’t kept on Steam, so Aether left them out. They show on Steam’s site.</p>}
        {!online && <p>Aether is Offline, so any pictures it hasn’t saved are missing.</p>}
        <button type="button" className="button" onClick={openOnSteam}>
          {post.kind === 'stream' ? 'Watch on Steam in your browser' : 'Open on Steam in your browser'}
        </button>
      </div>
    </main>
  );
}

interface PartsProps {
  parts: PostPart[];
  openLink: (link: number) => void;
  openOnSteam: () => void;
}

/** What someone wrote, as parts to read. Guides use it too. */
export function Parts({ parts, ...open }: PartsProps) {
  // A post never changes while it is open, so a part's place is enough to tell it apart.
  return parts.map((part, at) => <Part key={at} part={part} {...open} />);
}

function Part({ part, openLink, openOnSteam }: { part: PostPart } & Omit<PartsProps, 'parts'>): ReactNode {
  if (part.kind === 'text') return part.text;
  if (part.kind === 'rule') return <hr />;
  if (part.kind === 'picture') return <Picture src={part.src} />;
  if (part.kind === 'video') {
    const { link } = part;
    return (
      <div className="post-video">
        <span>This post has a video here.</span>
        <button type="button" className="button" onClick={() => (link === null ? openOnSteam() : openLink(link))}>
          {link === null ? 'Watch on Steam in your browser' : 'Watch on YouTube in your browser'}
        </button>
      </div>
    );
  }
  const inside = <Parts parts={part.inside} openLink={openLink} openOnSteam={openOnSteam} />;
  switch (part.kind) {
    case 'bold':
      return <strong>{inside}</strong>;
    case 'italic':
      return <em>{inside}</em>;
    case 'underline':
      return <u>{inside}</u>;
    case 'struck':
      return <s>{inside}</s>;
    case 'link':
      return (
        <button type="button" className="post-link" title={`Opens ${part.site} in your browser`} onClick={() => openLink(part.link)}>
          {inside}
          <span className="unseen"> (opens {part.site} in your browser)</span>
          <span className="link-site" aria-hidden="true">
            {' '}
            ({part.site})
          </span>
        </button>
      );
    // Not a real paragraph, because Steam puts lists and pictures in them.
    case 'paragraph':
      return <div className="post-paragraph">{inside}</div>;
    case 'heading':
      return part.level === 2 ? <h2>{inside}</h2> : <h3>{inside}</h3>;
    case 'list':
      return part.ordered ? <ol>{inside}</ol> : <ul>{inside}</ul>;
    case 'item':
      return <li>{inside}</li>;
    case 'table':
      return (
        <div className="post-table" tabIndex={0} role="group" aria-label="Table">
          <table>
            <tbody>{inside}</tbody>
          </table>
        </div>
      );
    case 'row':
      return <tr>{inside}</tr>;
    case 'cell':
      return part.head ? <th>{inside}</th> : <td>{inside}</td>;
    case 'quote':
      return <blockquote>{inside}</blockquote>;
    case 'spoiler':
      return (
        <details>
          <summary>Show spoiler</summary>
          <div>{inside}</div>
        </details>
      );
  }
}

/** Left out if it can't be loaded, such as while Offline. Steam doesn't say what is in one. */
function Picture({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? null : <img className="post-picture" src={src} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} />;
}
