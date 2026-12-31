import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { LONGEST_NAME } from '../lib/collections';

interface Props {
  /** Gives false if it couldn't be made, so that the name can be changed. */
  create: (name: string) => Promise<boolean>;
}

/** A button that turns into a field for the new collection's name. */
export function NewCollection({ create }: Props) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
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
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await create(name)) close();
  };

  if (!naming) {
    return (
      <button type="button" ref={opener} className="chip chip-new" aria-label="New collection" title="New collection" onClick={() => setNaming(true)}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
          <path d="M8 2.5v11M2.5 8h11" />
        </svg>
      </button>
    );
  }
  return (
    <form className="new-collection" onSubmit={submit} onKeyDown={(event) => event.key === 'Escape' && close()}>
      <input type="text" className="name-field" aria-label="Collection name" placeholder="Collection name" maxLength={LONGEST_NAME} autoComplete="off" spellCheck={false} autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      <button type="submit" className="button button-main">
        Create
      </button>
      <button type="button" className="link" onClick={close}>
        Cancel
      </button>
    </form>
  );
}
