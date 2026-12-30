import { useEffect, useState } from 'react';

/** Long enough to read the longest message, without staying in the way. */
export const MESSAGE_TIME = 12_000;

/** One thing to say. Saying the same words again makes a new one, so its time starts again. */
export interface Said {
  text: string;
  undo?: () => void;
}

interface Props {
  said: Said;
  dismiss: () => void;
}

/** A short message at the bottom of the window. It goes away by itself, but not while the pointer or the keyboard is on it. */
export function Message({ said, dismiss }: Props) {
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = pointed || focused;

  useEffect(() => {
    if (held) return;
    const timer = setTimeout(dismiss, MESSAGE_TIME);
    return () => clearTimeout(timer);
  }, [said, held, dismiss]);

  return (
    <div onPointerEnter={() => setPointed(true)} onPointerLeave={() => setPointed(false)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <span>{said.text}</span>
      {said.undo && (
        <button type="button" onClick={said.undo}>
          Undo
        </button>
      )}
      <button type="button" onClick={dismiss}>
        Dismiss
      </button>
    </div>
  );
}
