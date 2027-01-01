import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LONGEST_STATUS } from '../lib/profile';

interface Props {
  status: string | null;
  /** False if it didn't work. */
  save: (status: string) => Promise<boolean>;
}

/** What the owner says they are up to, in their own words. Pressing it turns it into a box to type in. */
export function Status({ status, save }: Props) {
  /** Null while it isn't being changed. */
  const [draft, setDraft] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const editing = draft !== null;
  const wasEditing = useRef(false);
  // The box and the button take each other's place, so the keyboard has to follow.
  useEffect(() => {
    if (editing) input.current?.select();
    else if (wasEditing.current) button.current?.focus({ preventScroll: true });
    wasEditing.current = editing;
  }, [editing]);

  if (draft === null) {
    return (
      <button ref={button} type="button" className="status" data-show="status" data-empty={!status} title={status ? 'Change your status' : undefined} aria-label={status ? `Your status: ${status}. Change it` : undefined} onClick={() => setDraft(status ?? '')}>
        {status ? `“${status}”` : 'What are you up to?'}
      </button>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim() === (status ?? '') || (await save(draft))) setDraft(null);
  };

  return (
    <form
      className="key-line status-form"
      data-show="status"
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Otherwise it would leave the page too.
        event.preventDefault();
        setDraft(null);
      }}
    >
      <input ref={input} type="text" autoComplete="off" maxLength={LONGEST_STATUS} value={draft} aria-label="Your status" placeholder="What are you up to?" onChange={(event) => setDraft(event.target.value)} />
      <button type="submit" className="button button-main">
        Save
      </button>
      <button type="button" className="button" onClick={() => setDraft(null)}>
        Cancel
      </button>
    </form>
  );
}
