import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Profile } from '../../shared/home';
import { LONGEST_NAME, PICTURES } from '../lib/profile';

interface Props {
  profile: Profile;
  /** False if it didn't work. */
  rename: (name: string) => Promise<boolean>;
  /** Null is the owner's own. */
  choose: (picture: string | null) => void;
  add: (file: File) => Promise<void>;
  close: () => void;
}

/** Changes the profile's name and picture. A picture is used as soon as it's pressed. */
export function EditProfile({ profile, rename, choose, add, close }: Props) {
  const [name, setName] = useState(profile.name ?? '');
  const [adding, setAdding] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === (profile.name ?? '') || (await rename(name))) close();
  };

  const addFile = async (file: File | undefined) => {
    if (!file) return;
    setAdding(true);
    await add(file);
    setAdding(false);
  };

  const choice = (id: string | null, src: string, label: string) => (
    <button key={id ?? 'own'} type="button" className="picture-choice" aria-pressed={profile.picture === id} aria-label={label} title={label} onClick={() => choose(id)}>
      <img src={src} alt="" draggable={false} />
    </button>
  );

  return (
    <form className="customise edit-profile" id="edit-profile" aria-label="Edit profile" onSubmit={submit} onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Otherwise it would leave the page too.
        event.preventDefault();
        close();
      }}>
      <label htmlFor="profile-name">Name</label>
      <div className="key-line">
        <input id="profile-name" ref={input} type="text" autoComplete="off" spellCheck={false} maxLength={LONGEST_NAME} value={name} aria-describedby="profile-name-note" onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="button button-main">
          Done
        </button>
      </div>
      <p id="profile-name-note">Any name you like, or leave it empty. Home greets you with it.</p>

      <div role="group" aria-labelledby="own-picture">
        <h3 id="own-picture">Your own picture</h3>
        <div className="picture-choices">
          {profile.own && choice(null, profile.own, 'Your own picture')}
          <input
            ref={picker}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp"
            hidden
            onChange={(event) => {
              void addFile(event.target.files?.[0]);
              // So that choosing the same file again still counts.
              event.target.value = '';
            }}
          />
          <button type="button" className="button" aria-disabled={adding} onClick={() => !adding && picker.current?.click()}>
            {adding ? 'Adding…' : profile.own ? 'Choose another picture' : 'Choose a picture'}
          </button>
        </div>
        <p>Aether keeps a small square copy, cut from the middle. Moving pictures stay still.</p>
      </div>

      {PICTURES.map(({ title, pictures }) => (
        <div key={title} role="group" aria-label={title}>
          <h3>{title}</h3>
          <div className="picture-choices">{pictures.map(({ id, src, label }) => choice(id, src, label))}</div>
        </div>
      ))}
      <p>Characters drawn by Lisa Wischofsky, and Nimbus, Aether’s mascot. Art from The Metropolitan Museum of Art. None of it is AI-generated.</p>
    </form>
  );
}
