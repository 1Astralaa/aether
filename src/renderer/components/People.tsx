import { useState } from 'react';
import { everyoneLabel, type NamedPerson } from '../lib/people';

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

/** Chooses one account's progress, or everyone's together, for a game more than one has. */
export function WhoseProgress({ owners, chosen, choose }: { owners: NamedPerson[]; chosen: string | null; choose: (account: string | null) => void }) {
  return (
    <div className="whose" role="group" aria-label="Whose progress to show">
      <button type="button" className="chip" aria-pressed={chosen === null} onClick={() => choose(null)}>
        {everyoneLabel(owners)}
      </button>
      {owners.map(({ id, picture, label }) => (
        <button key={id} type="button" className="chip chip-person" aria-pressed={chosen === id} onClick={() => choose(id)}>
          <Avatar picture={picture} label={label} />
          <span className="person-name">{label}</span>
        </button>
      ))}
    </div>
  );
}
