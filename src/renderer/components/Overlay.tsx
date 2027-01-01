import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

interface Props {
  /** The id of the heading that names it. */
  labelledBy: string;
  /** For a panel with styles of its own. */
  kind?: string;
  /** Whether a press outside leaves it open, because something typed in it would be lost. */
  stays?: boolean;
  /** Colours of its own. */
  style?: CSSProperties;
  close: () => void;
  children: ReactNode;
}

/** A panel in front of everything else. App blurs what is behind it. Closes with its button, Esc or, unless it `stays`, a press outside it. */
export function Overlay({ labelledBy, kind, stays = false, style, close, children }: Props) {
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
      data-kind={kind}
      onPointerDown={(event) => (pressedOutside.current = event.target === event.currentTarget)}
      onClick={(event) => !stays && pressedOutside.current && event.target === event.currentTarget && close()}
    >
      <div className="overlay-panel" style={style} role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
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
