import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  /** What the button says. */
  label: ReactNode;
  /** The button's id. What it opens is named after it. */
  id: string;
  /** What a screen reader calls the part that opens. */
  title: string;
  /** Lets Nimbus point at the button. */
  'data-show'?: string;
  className: string;
  children: (close: () => void) => ReactNode;
}

/** A button that opens something just below it. Escape, a click elsewhere or moving on with Tab closes it. */
export function Dropdown({ label, id, title, 'data-show': show, className, children }: Props) {
  const [open, setOpen] = useState(false);
  const all = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => !all.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={all}
      className="dropdown"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      // Nothing gets the keyboard when an empty part is clicked, and that shouldn't close it.
      onBlur={(event) => event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && setOpen(false)}
    >
      <button type="button" ref={button} id={id} className="chip chip-opens" data-show={show} aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(!open)}>
        {label}
        <Chevron />
      </button>
      <div id={`${id}-panel`} role="group" aria-label={title} className={`dropdown-panel ${className}`} hidden={!open}>
        {open && children(close)}
      </div>
    </div>
  );
}

export function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M2 4.5 6 8.5 10 4.5" />
    </svg>
  );
}
