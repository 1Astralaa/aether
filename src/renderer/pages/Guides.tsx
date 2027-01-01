import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GuideCard, GuideList, GuidePage, LibraryGame } from '../../shared/home';
import { Cover } from '../components/Cover';
import { guideLine, guidesEmpty, LONGEST_SEARCH } from '../lib/guides';
import { Parts } from './Post';

interface Shared {
  game: LibraryGame;
  now: Date;
  online: boolean;
  back: () => void;
  openOnSteam: () => void;
}

interface ListProps extends Shared {
  /** What was last looked for, or nothing for the best ones. */
  words: string;
  look: (words: string) => void;
  load: (gameId: string, words: string) => Promise<GuideList>;
  read: (guide: GuideCard) => void;
  /** Called once the list is on the page. */
  ready: () => void;
  /** Opens the part of Settings for connecting Steam. */
  connect: () => void;
}

const FAILED: GuideList = { guides: [], problem: 'Aether couldn’t load the guides. Go back, then open them again.', connect: false };

export const guideId = (id: string) => `guide-${id}`;

/** Guides other players have written about a game on Steam. */
export function Guides({ game, now, online, words, look, load, read, ready, connect, back, openOnSteam }: ListProps) {
  const title = useRef<HTMLHeadingElement>(null);
  // Tells a screen reader that the page changed, and starts keyboard use from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const [typed, setTyped] = useState(words);
  const [list, setList] = useState<GuideList | null>(null);
  // Going Online is a reason to ask again.
  useEffect(() => {
    let current = true;
    setList(null);
    load(game.id, words).then((found) => current && setList(found), () => current && setList(FAILED));
    return () => {
      current = false;
    };
  }, [game.id, words, online, load]);

  useLayoutEffect(() => {
    if (list?.guides.length) ready();
    // Only as the list arrives.
  }, [list]);

  const empty = guidesEmpty(list, words, game.name);
  return (
    <main className="wide">
      <div className="page-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            Guides for {game.name}
          </h1>
          <p>Written by other players on Steam, so they may be wrong or give the story away.</p>
        </div>
        <button type="button" className="button" onClick={back}>
          Back
        </button>
      </div>
      <form
        className="guide-find"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          look(typed.trim());
        }}
      >
        <input type="search" className="name-field" aria-label="Search these guides" placeholder="Such as achievements or a boss’s name" autoComplete="off" spellCheck={false} maxLength={LONGEST_SEARCH} value={typed} onChange={(event) => setTyped(event.target.value)} />
        <button type="submit" className="button">
          Search guides
        </button>
        {words && (
          <button
            type="button"
            className="button"
            onClick={() => {
              setTyped('');
              look('');
            }}
          >
            Show the best ones
          </button>
        )}
      </form>
      <div role="status">{empty ? <p>{empty}</p> : <p className="unseen">{list?.guides.length} guides</p>}</div>
      {list && list.guides.length > 0 && (
        <ul className="guides">
          {list.guides.map((guide) => (
            <li key={guide.id}>
              <button type="button" id={guideId(guide.id)} className="guide-card" onClick={() => read(guide)}>
                <Cover src={guide.picture ?? game.cover} name={guide.title} />
                <span className="guide-words">
                  <span className="card-name">{guide.title}</span>
                  <span className="card-quiet">{guideLine(guide, now)}</span>
                  {guide.summary && <span className="card-quiet guide-summary">{guide.summary}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="guides-end community">
        {list?.connect && (
          <button type="button" className="button button-main" onClick={connect}>
            Connect Steam in Settings
          </button>
        )}
        {list && (
          <button type="button" className="button" onClick={openOnSteam}>
            See all guides on Steam in your browser
          </button>
        )}
      </div>
    </main>
  );
}

interface ReadProps extends Shared {
  guide: GuideCard;
  load: (guideId: string) => Promise<GuidePage>;
  openLink: (link: number) => void;
}

/** One guide, to read here. */
export function ReadGuide({ guide, game, now, online, load, back, openOnSteam, openLink }: ReadProps) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const [page, setPage] = useState<GuidePage | null>(null);
  useEffect(() => {
    let current = true;
    load(guide.id).then(
      (found) => current && setPage(found),
      () => current && setPage({ sections: [], leftOut: false, problem: 'Aether couldn’t load this guide. Go back, then open it again.' }),
    );
    return () => {
      current = false;
    };
  }, [guide.id, online, load]);

  const sections = page?.sections ?? [];
  const titled = sections.flatMap(({ title }, at) => (title ? [{ title, at }] : []));
  const goTo = (at: number) => {
    const heading = document.getElementById(`section-${at}`);
    heading?.scrollIntoView();
    heading?.focus({ preventScroll: true });
  };
  return (
    <main className="post from-players">
      <button type="button" className="button" onClick={back}>
        Back
      </button>
      <div className="post-head">
        <h1 ref={title} tabIndex={-1}>
          {guide.title}
        </h1>
        <p>
          A guide for {game.name}. {guideLine(guide, now)}
        </p>
      </div>
      {titled.length > 2 && (
        <nav className="guide-contents" aria-labelledby="guide-contents">
          <h2 id="guide-contents">In this guide</h2>
          <ol>
            {titled.map(({ title, at }) => (
              <li key={at}>
                <button type="button" className="post-link" onClick={() => goTo(at)}>
                  {title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
      {sections.map(({ title, parts }, at) => (
        // A guide never changes while it is open, so a section's place is enough to tell it apart.
        <section key={at} className="guide-section">
          {title && (
            <h2 id={`section-${at}`} tabIndex={-1}>
              {title}
            </h2>
          )}
          <div className="post-body">
            <Parts parts={parts} openLink={openLink} openOnSteam={openOnSteam} />
          </div>
        </section>
      ))}
      <div role="status">{!page ? <p>Asking Steam for the guide</p> : page.problem && <p>{page.problem}</p>}</div>
      <div className="post-end">
        {page?.leftOut && <p>Aether left out some pictures, because they aren’t kept on Steam or Steam didn’t say where they are. They show on Steam’s site.</p>}
        {!online && sections.length > 0 && <p>Aether is Offline, so any pictures it hasn’t saved are missing.</p>}
        <button type="button" className="button" onClick={openOnSteam}>
          Open on Steam in your browser
        </button>
      </div>
    </main>
  );
}
