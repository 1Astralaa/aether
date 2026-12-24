import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  /** The id of the heading that names it. */
  labelledBy: string;
  close: () => void;
  children: ReactNode;
}

/** A panel in front of everything else. App blurs what is behind it. Closes with its button, Esc or a press outside it. */
export function Overlay({ labelledBy, close, children }: Props) {
  /** Whether the press began outside, so selecting text and letting go outside doesn't close it. */
  const pressedOutside = useRef(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  return (
    <div
      className="overlay"
      onPointerDown={(event) => (pressedOutside.current = event.target === event.currentTarget)}
      onClick={(event) => pressedOutside.current && event.target === event.currentTarget && close()}
    >
      <div className="overlay-panel" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        <button type="button" className="overlay-close" aria-label="Close" onClick={close}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div className="overlay-scroll">{children}</div>
      </div>
    </div>
  );
}
