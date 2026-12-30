interface Props {
  id?: string;
  /** The game's name. */
  name: string;
  on: boolean;
  set: (on: boolean) => void;
  /** The bigger one on a game's page. */
  large?: boolean;
}

/** Adds a game to the favourites, or takes it out. */
export function Star({ id, name, on, set, large = false }: Props) {
  return (
    <button type="button" id={id} className={large ? 'star star-large' : 'star'} aria-pressed={on} aria-label={`Favourite ${name}`} title={on ? 'Remove from favourites' : 'Add to favourites'} onClick={() => set(!on)}>
      <span>
        <svg viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.8-5.4 2.8 1-6-4.4-4.3 6.1-.9Z" />
        </svg>
      </span>
    </button>
  );
}
