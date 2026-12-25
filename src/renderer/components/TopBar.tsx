import { useLayoutEffect, useRef, useState } from 'react';
import logo from '../../../assets/icon.svg';
import { CURRENT_VERSION } from '../lib/changelog';
import { PAGES, type PageId } from '../pages/pages';

const MENU = ['home', 'library', 'store', 'news', 'settings'] as const;

interface Props {
  page: PageId;
  go: (page: PageId) => void;
  query: string;
  search: (words: string) => void;
  online: boolean;
  setOnline: (online: boolean) => void;
  /** Only there when there is an update to install. */
  update?: () => void;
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

export function TopBar({ page, go, query, search, online, setOnline, update }: Props) {
  const menu = useRef<HTMLElement>(null);
  const [highlight, setHighlight] = useState<string>();
  const current = page === 'themes' ? 'settings' : page;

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
  }, [current]);

  const button = (id: PageId) => (
    <button key={id} type="button" className="nav-button" aria-current={page === id ? 'page' : page === 'themes' && id === 'settings' ? 'true' : undefined} onClick={() => go(id)}>
      {PAGES[id].title}
    </button>
  );
  return (
    <header className="top-bar">
      <span className="wordmark">Aether</span>
      <nav aria-label="Main" ref={menu}>
        {MENU.map(button)}
        {/* The menu again in the highlight's colours, cut down to the current button. Moving the cut slides the highlight, and words stay readable under it. */}
        <div className="nav-highlight" aria-hidden="true" data-shown={MENU.some((id) => id === current)} style={{ clipPath: highlight }}>
          {MENU.map((id) => (
            <span key={id}>{PAGES[id].title}</span>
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
      {update && (
        <button type="button" className="button update-button" aria-label="Update Aether. It closes, updates and opens again" onClick={update}>
          Update
        </button>
      )}
      {button('changelog')}
    </header>
  );
}
