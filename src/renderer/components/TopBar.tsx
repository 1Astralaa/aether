import { PAGES, type PageId } from '../pages/pages';

interface Props {
  page: PageId;
  go: (page: PageId) => void;
  query: string;
  search: (words: string) => void;
}

export function TopBar({ page, go, query, search }: Props) {
  const button = (id: PageId) => (
    <button key={id} type="button" className="nav-button" aria-current={page === id ? 'page' : page === 'themes' && id === 'settings' ? 'true' : undefined} onClick={() => go(id)}>
      {PAGES[id].title}
    </button>
  );
  return (
    <>
      <div className="title-bar" aria-hidden="true">
        Aether
      </div>
      <header className="top-bar">
        <span className="wordmark">Aether</span>
        <nav aria-label="Main">{(['home', 'library', 'store', 'settings'] as const).map(button)}</nav>
        <input type="search" aria-label={page === 'store' ? 'Search' : 'Search your library'} placeholder="Search" value={query} onChange={(event) => search(event.target.value)} />
        <span className="connection">Offline</span>
        {button('changelog')}
      </header>
    </>
  );
}
