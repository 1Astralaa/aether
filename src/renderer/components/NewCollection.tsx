import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { LONGEST_NAME } from '../lib/collections';

interface Props {
  /** Gives false if it couldn't be made, so that the name can be changed. */
  create: (name: string, smart: boolean) => Promise<boolean>;
  /** Whether it can be one that fills itself. */
  canBeSmart?: boolean;
}

/** A button that turns into a field for the new collection's name. */
export function NewCollection({ create, canBeSmart = false }: Props) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [smart, setSmart] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);

  // The field and its buttons go away, so keep the keyboard's place, unless making it moved that somewhere else.
  useLayoutEffect(() => {
    if (naming || !closed.current) return;
    closed.current = false;
    if (document.activeElement === document.body) opener.current?.focus();
  }, [naming]);

  const close = () => {
    closed.current = true;
    setNaming(false);
    setName('');
    setSmart(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await create(name, smart)) close();
  };

  if (!naming) {
    return (
      <button type="button" ref={opener} className="chip chip-new" data-show="new-collection" aria-label="New collection" title="New collection" onClick={() => setNaming(true)}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
          <path d="M8 2.5v11M2.5 8h11" />
        </svg>
      </button>
    );
  }
  return (
    <form className="new-collection" onSubmit={submit} onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Otherwise it would leave the page too.
        event.preventDefault();
        close();
      }}>
      <input type="text" className="name-field" aria-label="Collection name" placeholder="Collection name" maxLength={LONGEST_NAME} autoComplete="off" spellCheck={false} autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      {canBeSmart && (
        <button type="button" className="chip" aria-pressed={smart} title="Fills itself with the games that fit your rules" onClick={() => setSmart(!smart)}>
          Smart
        </button>
      )}
      <button type="submit" className="button button-main">
        Create
      </button>
      <button type="button" className="link" onClick={close}>
        Cancel
      </button>
    </form>
  );
}
