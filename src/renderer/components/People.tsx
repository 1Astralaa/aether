import { useState } from 'react';
import type { NamedPerson } from '../lib/people';

/** An account's picture, or the first letter of its name. The name must be next to it. */
export function Avatar({ picture, label }: { picture: string | null; label: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return picture && picture !== broken ? (
    <img className="avatar" src={picture} alt="" draggable={false} onError={() => setBroken(picture)} />
  ) : (
    <span className="avatar" aria-hidden="true">
      {[...label][0]?.toUpperCase()}
    </span>
  );
}

/** Accounts by picture and name, on one line if they fit. */
export function People({ people }: { people: NamedPerson[] }) {
  return (
    <ul className="people" aria-label={people.length > 1 ? 'Accounts' : 'Account'}>
      {people.map(({ id, picture, label }) => (
        <li key={id}>
          <Avatar picture={picture} label={label} />
          <span className="person-name">{label}</span>
        </li>
      ))}
    </ul>
  );
}
