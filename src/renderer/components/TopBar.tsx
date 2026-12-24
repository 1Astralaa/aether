import { PAGES, type PageId } from '../pages/pages';

export function TopBar({ page, go }: { page: PageId; go: (page: PageId) => void }) {
  const button = (id: PageId) => (
    <button key={id} type="button" className="nav-button" aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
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
        <nav aria-label="Main">{(['home', 'library', 'prices', 'settings'] as const).map(button)}</nav>
        <span className="connection">Offline</span>
        {button('changelog')}
      </header>
    </>
  );
}
