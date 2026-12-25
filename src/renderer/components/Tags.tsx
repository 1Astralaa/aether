import { tagsFor } from '../lib/tags';

interface Props {
  tags: string[];
  /** Shows games with this tag in the Store. */
  show: (tag: string) => void;
}

/** A game's tags, on its own page. */
export function Tags({ tags, show }: Props) {
  return (
    <ul className="tags" aria-label="Tags">
      {tagsFor(tags).map(({ id, name }) => (
        <li key={id}>
          <button type="button" className="chip" aria-label={`${name}: see more in the Store`} onClick={() => show(id)}>
            {name}
          </button>
        </li>
      ))}
    </ul>
  );
}
