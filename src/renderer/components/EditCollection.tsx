import { useEffect, useRef, useState } from 'react';
import type { Collection } from '../../shared/home';
import { LONGEST_NAME } from '../lib/collections';

interface Props {
  collection: Collection;
  /** Gives false if the name couldn't be used. */
  rename: (name: string) => Promise<boolean>;
  remove: () => void;
  done: () => void;
}

/** Shown above the games while the owner chooses which belong in a collection. */
export function EditCollection({ collection, rename, remove, done }: Props) {
  const [name, setName] = useState(collection.name);
  const panel = useRef<HTMLElement>(null);
  // Tells a screen reader what opened, and starts keyboard use from here.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);

  const save = async () => {
    if (name.trim() !== collection.name && !(await rename(name))) setName(collection.name);
  };

  return (
    <section className="edit-collection" ref={panel} tabIndex={-1} aria-label={`Edit ${collection.name}`}>
      <input
        type="text"
        className="name-field"
        aria-label="Rename collection"
        maxLength={LONGEST_NAME}
        autoComplete="off"
        spellCheck={false}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === 'Enter' && save()}
      />
      <p>Choose what belongs here. This only changes Aether, never your stores.</p>
      <button type="button" className="button" onClick={remove}>
        Delete collection
      </button>
      <button type="button" className="button button-main" onClick={done}>
        Done
      </button>
    </section>
  );
}
