import { useLayoutEffect, useRef, useState } from 'react';
import logo from '../../../assets/icon-small.svg';
import { CURRENT_VERSION } from '../lib/changelog';
import { MENU, isInMenu, navId } from '../lib/moving';
import { recapButton } from '../lib/recap';
import { PAGES, type PageId } from '../pages/pages';

interface Props {
  page: PageId;
  go: (page: PageId) => void;
  /** How many games got cheaper or became free since the owner last opened the wishlist, or null if this copy of Aether has no wishlist. */
  wishNews: number | null;
  query: string;
  search: (words: string) => void;
  online: boolean;
  setOnline: (online: boolean) => void;
  /** The ids of the recaps that can be opened now. */
  recaps: string[];
  openRecap: (id: string) => void;
  /** Only there when there is an update to install. */
  update?: () => void;
  /** The picture and name on the owner's profile. Missing in the older version, which has none. */
  profile?: { picture: string; name: string | null };
  /** The game that is being played, if there is one. */
  playing?: string;
}

/** The strip Windows draws its own buttons on. */
export function TitleBar() {
  return (
    <div className="title-bar" aria-hidden="true">
      <img src={logo} alt="" />
      Aether {CURRENT_VERSION.version}
    </div>
  );
}

export function TopBar({ page, go, wishNews, query, search, online, setOnline, recaps, openRecap, update, profile, playing }: Props) {
  const menu = useRef<HTMLElement>(null);
  const [highlight, setHighlight] = useState<string>();

  useLayoutEffect(() => {
    const nav = menu.current;
    if (!nav) return;
    const measure = () => {
      const at = nav.querySelector<HTMLElement>('[aria-current]');
      if (!at) return;
      const right = nav.clientWidth - at.offsetLeft - at.offsetWidth;
      const bottom = nav.clientHeight - at.offsetTop - at.offsetHeight;
      setHighlight(`inset(${at.offsetTop}px ${right}px ${bottom}px ${at.offsetLeft}px round 12px)`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of [nav, ...nav.querySelectorAll('button')]) observer.observe(el);
    return () => observer.disconnect();
  }, [page]);

  const pages = MENU.filter((id) => id !== 'wishlist' || wishNews !== null);
  const count = (id: PageId) => (id === 'wishlist' && wishNews ? <b className="nav-count">{wishNews}</b> : null);

  /** Such as 1 for Home, or null for a page outside the menu. */
  const number = (id: PageId) => (isInMenu(id) ? MENU.indexOf(id) + 1 : null);

  const button = (id: PageId) => (
    <button key={id} id={navId(id)} type="button" title={number(id) ? `Ctrl+${number(id)}` : undefined} aria-keyshortcuts={number(id) ? `Control+${number(id)}` : undefined} className="nav-button" aria-current={page === id ? 'page' : undefined} aria-label={id === 'wishlist' && wishNews ? `Wishlist, ${wishNews} new` : undefined} onClick={() => go(id)}>
      {PAGES[id].title}
      {count(id)}
    </button>
  );
  return (
    <header className="top-bar">
      <span className="wordmark">Aether</span>
      <nav aria-label="Main" ref={menu}>
        <div className="nav-pages" data-show="pages">
          {pages.map(button)}
        </div>
        {/* The menu again in the highlight's colours, cut down to the current button. Moving the cut slides the highlight, and words stay readable under it. */}
        <div className="nav-highlight" aria-hidden="true" data-shown={isInMenu(page)} style={{ clipPath: highlight }}>
          {pages.map((id) => (
            <span key={id}>
              {PAGES[id].title}
              {count(id)}
            </span>
          ))}
        </div>
      </nav>
      <input type="search" aria-label={page === 'store' ? 'Search' : 'Search your library'} placeholder="Search" value={query} onChange={(event) => search(event.target.value)} />
      <button
        type="button"
        className="connection"
        data-online={online}
        aria-label={online ? 'Online. Press to block all connections' : 'Offline. Press to allow connections'}
        onClick={() => setOnline(!online)}
      >
        <span className="connection-switch" />
        <span className="connection-label">{online ? 'Online' : 'Offline'}</span>
      </button>
      {recaps.map((id) => (
        <button key={id} type="button" className="button recap-button" onClick={() => openRecap(id)}>
          {recapButton(id)}
        </button>
      ))}
      {update && (
        <button type="button" className="button update-button" aria-label="Update Aether. It closes, updates and opens again" onClick={update}>
          Update
        </button>
      )}
      <div className="top-bar-end">
        {button('changelog')}
        <button
          type="button"
          id={navId('settings')}
          className="nav-button settings-button"
          data-show="settings"
          aria-label={PAGES.settings.title}
          title={PAGES.settings.title}
          aria-current={page === 'settings' ? 'page' : undefined}
          onClick={() => go('settings')}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.4 5L10.6 2.3L13.4 2.3L13.6 5L15.8 5.9L17.8 4.1L19.9 6.2L18.1 8.2L19 10.4L21.7 10.6L21.7 13.4L19 13.6L18.1 15.8L19.9 17.8L17.8 19.9L15.8 18.1L13.6 19L13.4 21.7L10.6 21.7L10.4 19L8.2 18.1L6.2 19.9L4.1 17.8L5.9 15.8L5 13.6L2.3 13.4L2.3 10.6L5 10.4L5.9 8.2L4.1 6.2L6.2 4.1L8.2 5.9Z" />
            <circle cx="12" cy="12" r="3.2" />
          </svg>
        </button>
        {profile && (
          <button type="button" id={navId('profile')} className="profile-button" data-show="profile" data-playing={playing !== undefined} aria-label={`${PAGES.profile.title}${profile.name ? `, ${profile.name}` : ''}${playing ? `. Playing ${playing}` : ''}`} title={playing ? `Playing ${playing}` : PAGES.profile.title} aria-current={page === 'profile' || page === 'room' ? 'page' : undefined} onClick={() => go('profile')}>
            <img src={profile.picture} alt="" draggable={false} />
          </button>
        )}
      </div>
    </header>
  );
}
