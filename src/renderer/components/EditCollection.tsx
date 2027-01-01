import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Collection, MarkColour, MarkIcon } from '../../shared/home';
import { LONGEST_NAME } from '../lib/collections';
import { MarkChoices } from './MarkChoices';

interface Props {
  collection: Collection;
  /** What to do here. */
  note?: string;
  /** A smart collection's rules, under everything else. */
  children?: ReactNode;
  /** Gives false if the name couldn't be used. */
  rename: (name: string) => Promise<boolean>;
  /** Changes its colour and small picture. */
  mark: (colour: MarkColour | null, icon: MarkIcon | null) => void;
  remove: () => void;
  done: () => void;
}

/** Shown above the games while the owner chooses which belong in a collection. */
export function EditCollection({ collection, note = 'Choose what belongs here. This only changes Aether, never your stores.', children, rename, mark, remove, done }: Props) {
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
      <p>{note}</p>
      <button type="button" className="button" onClick={remove}>
        Delete collection
      </button>
      <button type="button" className="button button-main" onClick={done}>
        Done
      </button>
      <MarkChoices collection={collection} mark={mark} />
      {children}
    </section>
  );
}
