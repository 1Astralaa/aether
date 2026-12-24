import { PAGES, type PageId } from './pages';

export function NotReady({ page }: { page: PageId }) {
  return (
    <main className="narrow">
      <h1>{PAGES[page].title}</h1>
      <p>{PAGES[page].notReady}</p>
    </main>
  );
}
