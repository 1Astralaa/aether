import type { ReactNode } from 'react';
import { MARK_COLOURS, MARK_ICONS, type Collection, type MarkColour, type MarkIcon } from '../../shared/home';
import { MarkPicture } from './CollectionMark';

interface Props {
  collection: Collection;
  mark: (colour: MarkColour | null, icon: MarkIcon | null) => void;
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Where the owner gives a collection its own colour and small picture. */
export function MarkChoices({ collection, mark }: Props) {
  const [colour, icon] = [collection.colour ?? null, collection.icon ?? null];
  const inColour = colour ? { color: `var(--mark-${colour})` } : undefined;

  const group = (title: string, none: ReactNode, choices: ReactNode) => (
    <div role="group" aria-label={title}>
      <h2>{title}</h2>
      <div>
        {none}
        {choices}
      </div>
    </div>
  );
  const nothing = (chosen: boolean, choose: () => void) => (
    <button type="button" className="chip" aria-pressed={chosen} onClick={choose}>
      None
    </button>
  );

  return (
    <div className="mark-choices" data-show="marks">
      {group(
        'Colour',
        nothing(!colour, () => mark(null, icon)),
        MARK_COLOURS.map((id) => (
          <button key={id} type="button" className="mark-choice" aria-label={capital(id)} title={capital(id)} aria-pressed={colour === id} style={{ color: `var(--mark-${id})` }} onClick={() => mark(id, icon)}>
            <svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor" aria-hidden="true">
              <circle cx="11" cy="11" r="10" />
            </svg>
          </button>
        )),
      )}
      {group(
        'Icon',
        nothing(!icon, () => mark(colour, null)),
        MARK_ICONS.map((id) => (
          <button key={id} type="button" className="mark-choice" aria-label={capital(id)} title={capital(id)} aria-pressed={icon === id} style={inColour} onClick={() => mark(colour, id)}>
            <MarkPicture icon={id} size={22} />
          </button>
        )),
      )}
    </div>
  );
}
