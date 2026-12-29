import type { ReactNode } from 'react';

interface ButtonProps {
  open: boolean;
  /** The id of the panel it opens. */
  panel: string;
  toggle: () => void;
}

export function CustomiseButton({ open, panel, toggle }: ButtonProps) {
  return (
    <button type="button" className="chip chip-opens" aria-expanded={open} aria-controls={panel} onClick={toggle}>
      Customise
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M2 4.5 6 8.5 10 4.5" />
      </svg>
    </button>
  );
}

interface PanelProps {
  id: string;
  open: boolean;
  /** Which page it changes. */
  page: string;
  note: string;
  reset: () => void;
  close: () => void;
  children: ReactNode;
}

/** The choices for a page, above the page itself so that each change shows straight away. */
export function CustomisePanel({ id, open, page, note, reset, close, children }: PanelProps) {
  return (
    <section id={id} className="customise" hidden={!open} aria-label={`Customise ${page}`}>
      <h2>Customise {page}</h2>
      <p>{note}</p>
      {children}
      <div className="customise-end">
        <button type="button" className="button button-main" onClick={close}>
          Done
        </button>
        <button type="button" className="button" onClick={reset}>
          Reset {page}
        </button>
      </div>
    </section>
  );
}
