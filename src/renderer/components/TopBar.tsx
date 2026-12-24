import logo from '../../../assets/icon.svg';
import { CURRENT_VERSION } from '../lib/changelog';
import { PAGES, type PageId } from '../pages/pages';

interface Props {
  page: PageId;
  go: (page: PageId) => void;
  query: string;
  search: (words: string) => void;
  online: boolean;
  setOnline: (online: boolean) => void;
}

export function TopBar({ page, go, query, search, online, setOnline }: Props) {
  const button = (id: PageId) => (
    <button key={id} type="button" className="nav-button" aria-current={page === id ? 'page' : page === 'themes' && id === 'settings' ? 'true' : undefined} onClick={() => go(id)}>
      {PAGES[id].title}
    </button>
  );
  return (
    <>
      <div className="title-bar" aria-hidden="true">
        <img src={logo} alt="" />
        Aether {CURRENT_VERSION.version}
      </div>
      <header className="top-bar">
        <span className="wordmark">Aether</span>
        <nav aria-label="Main">{(['home', 'library', 'store', 'settings'] as const).map(button)}</nav>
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
        {button('changelog')}
      </header>
    </>
  );
}
