import { useEffect, useRef, useState } from 'react';
import type { GameKind, LibraryGame, OwnChoice, PickedFile, PickResult } from '../../shared/home';
import { coverSource, coverToSend, fileName, firstScene, LONGEST_NAME, LONGEST_OPTIONS, readCover, SCENES, type CoverChoice } from '../lib/own';
import { Cover } from './Cover';
import { Overlay } from './Overlay';

const TITLE_ID = 'add-game-title';
const NOTE_ID = 'add-game-trust';

interface Props {
  /** The one being edited, or missing to add a new one. */
  game?: LibraryGame;
  /** The file that was picked or dropped last, or why it can't be used. */
  found: PickResult;
  /** Whether Windows' file picker is open. */
  picking: boolean;
  pick: () => void;
  /** Gives what went wrong, or nothing if it worked. `pick` is null to keep the same file. */
  save: (pick: number | null, choice: OwnChoice) => Promise<string>;
  /** Opens a game that is already in the library. */
  open: (gameId: string) => void;
  /** The names of games in the library, by their id. */
  nameOf: (gameId: string) => string;
  close: () => void;
}

/** Where the owner adds an .exe as a game or app, or changes one they added. */
export function AddGame({ game, found, picking, pick, save, open, nameOf, close }: Props) {
  const own = game?.own ?? undefined;
  const title = useRef<HTMLHeadingElement>(null);
  /** The pick that the owner wants although it looks like an installer. */
  const [anyway, setAnyway] = useState<number | null>(null);
  const { picked, problem } = found;
  // Choosing the same file again changes nothing.
  const already = picked?.already != null && picked.already !== game?.id ? picked.already : null;
  const installer = picked !== null && picked.installer && anyway !== picked.pick;
  const usable = picked !== null && already === null && !installer ? picked : null;
  const asks = !own && !usable;
  // Tells a screen reader that the panel changed, and starts keyboard use from here.
  useEffect(() => title.current?.focus({ preventScroll: true }), [asks]);
  const told = useRef<HTMLDivElement>(null);
  // Newer versions of the web engine give something back, which an effect mustn't.
  useEffect(() => void told.current?.scrollIntoView({ block: 'nearest' }), [found]);

  const choose = (label: string, main = false) => (
    <button type="button" className={main ? 'button button-main' : 'button'} aria-disabled={picking} onClick={picking ? undefined : pick}>
      {picking ? 'Choosing…' : label}
    </button>
  );

  /** Why the file that was picked can't be used, or not yet. */
  const notice = already ? (
    <div ref={told} className="add-notice" role="alert">
      <h2>{fileName(picked!.file)} is already in your library</h2>
      <p>It’s there as {nameOf(already)}.</p>
      <div>
        <button type="button" className="button" onClick={() => open(already)}>
          Open its page
        </button>
      </div>
    </div>
  ) : installer ? (
    <div ref={told} className="add-notice" role="alert">
      <h2>{fileName(picked!.file)} looks like an installer</h2>
      <p>Open it from its folder first, then add the game it installs. If it really is the game, you can add it as it is.</p>
      <div>
        <button type="button" className="button" onClick={() => setAnyway(picked!.pick)}>
          Add it anyway
        </button>
      </div>
    </div>
  ) : problem ? (
    <div ref={told} className="add-notice" role="alert">
      <p>{problem}</p>
    </div>
  ) : null;

  return (
    <Overlay kind="add" labelledBy={TITLE_ID} close={close} stays>
      <h1 id={TITLE_ID} ref={title} tabIndex={-1}>
        {own ? `Edit ${own.name}` : 'Add a game or app'}
      </h1>
      <p className="add-lead">{own ? 'This only changes how it looks and starts in Aether. The file stays as it is.' : usable ? 'Check the details. You can change them later.' : 'Pick the .exe that starts it, such as something you downloaded from itch.io.'}</p>
      {asks ? (
        <>
          <div className="add-drop">
            {choose(picked || problem ? 'Choose another file' : 'Choose a file', true)}
            <p>or drop the .exe on Aether</p>
          </div>
          {notice}
          <p className="add-trust">Aether only remembers where the file is. It never moves, changes or deletes it.</p>
        </>
      ) : (
        <Details key={own ? 'edit' : usable!.pick} own={own} picked={usable} notice={notice} chooseAnother={choose(own ? 'Choose a different file' : 'Choose another file')} save={save} close={close} />
      )}
    </Overlay>
  );
}

interface DetailsProps {
  own?: NonNullable<LibraryGame['own']>;
  /** A file to use, or null to keep the one it has. */
  picked: PickedFile | null;
  notice: React.ReactNode;
  chooseAnother: React.ReactNode;
  save: Props['save'];
  close: () => void;
}

function Details({ own, picked, notice, chooseAnother, save, close }: DetailsProps) {
  const [name, setName] = useState(own?.name ?? picked?.name ?? '');
  const [kind, setKind] = useState<GameKind>(own?.kind ?? 'game');
  const [options, setOptions] = useState(own?.options ?? '');
  const [cover, setCover] = useState<CoverChoice>(own ? { kind: own.cover ? 'keep' : 'plain' } : { kind: 'scene', id: firstScene(picked?.file ?? '') });
  /** The owner's own picture, kept while they try the others. */
  const [picture, setPicture] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const files = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);

  const addPicture = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setProblem('');
    try {
      const read = await readCover(file);
      if ('problem' in read) setProblem(read.problem);
      else {
        setPicture(read.picture);
        setCover({ kind: 'picture', picture: read.picture });
      }
    } catch {
      setProblem('Aether couldn’t use that picture. Try a different one.');
    }
    setReading(false);
  };

  const submit = async () => {
    if (saving) return;
    if (!name.trim()) {
      setProblem('Type a name first.');
      nameField.current?.focus();
      return;
    }
    setSaving(true);
    setProblem('');
    try {
      setProblem(await save(picked?.pick ?? null, { name, kind, options, cover: await coverToSend(cover) }));
    } catch {
      setProblem('Aether couldn’t save that. Try again.');
    }
    setSaving(false);
  };

  const swatch = (label: string, choice: CoverChoice, on: boolean) => {
    const src = coverSource(choice, own);
    return (
      <button key={label} type="button" className="cover-choice" aria-label={label} title={label} aria-pressed={on} onClick={() => setCover(choice)}>
        {src ? <img src={src} alt="" draggable={false} /> : <span aria-hidden="true">Aa</span>}
      </button>
    );
  };

  return (
    <form
      className="add-details"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div>
        <Cover src={coverSource(cover, own)} name={name.trim() || 'Its name'} />
        <div role="group" aria-label="Cover" className="cover-choices">
          {own?.cover && swatch('The cover it has now', { kind: 'keep' }, cover.kind === 'keep')}
          {picture && swatch('Your own picture', { kind: 'picture', picture }, cover.kind === 'picture')}
          {SCENES.map(({ id, label }) => swatch(label, { kind: 'scene', id }, cover.kind === 'scene' && cover.id === id))}
          {swatch('Just its name', { kind: 'plain' }, cover.kind === 'plain')}
        </div>
        <input
          ref={files}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp"
          hidden
          onChange={(event) => {
            void addPicture(event.target.files?.[0]);
            // So that choosing the same file again still counts.
            event.target.value = '';
          }}
        />
        <button type="button" className="button" aria-disabled={reading} onClick={() => !reading && files.current?.click()}>
          {reading ? 'Adding…' : 'Use your own picture'}
        </button>
      </div>
      <div>
        <label>
          <span>Name</span>
          <input ref={nameField} type="text" className="name-field" maxLength={LONGEST_NAME} autoComplete="off" spellCheck={false} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <div role="group" aria-labelledby="add-kind">
          <span id="add-kind">Type</span>
          <div className="add-kinds">
            {(['game', 'app'] as const).map((one) => (
              <button key={one} type="button" className="chip" aria-pressed={kind === one} onClick={() => setKind(one)}>
                {one === 'game' ? 'Game' : 'App'}
              </button>
            ))}
          </div>
          {kind === 'app' && <p className="add-trust">Apps have their own place in your library, and Aether doesn’t time them.</p>}
        </div>
        <div>
          <span>File</span>
          <p className="add-file">{picked?.file ?? own?.file}</p>
          {own?.missing && !picked && <p className="add-trust">Aether can’t find this file now. If it has moved, choose it again.</p>}
          {picked?.inside && <p className="add-trust">This is in the folder of {picked.inside}, which is already in your library.</p>}
          {chooseAnother}
          {notice}
        </div>
        <label>
          <span>Launch options, if it needs any</span>
          <input type="text" className="name-field" maxLength={LONGEST_OPTIONS} autoComplete="off" spellCheck={false} placeholder="For example -windowed" value={options} onChange={(event) => setOptions(event.target.value)} />
        </label>
        <div className="add-buttons">
          <p role="alert" className="add-problem">
            {problem}
          </p>
          <p id={NOTE_ID} className="add-trust">
            Only add files you trust. Aether starts them just as Windows would, and doesn’t scan them.
          </p>
          <div>
            <button type="submit" className="button button-main" aria-describedby={NOTE_ID} aria-disabled={saving}>
              {saving ? 'Saving…' : own ? 'Save changes' : 'Add to library'}
            </button>
            <button type="button" className="button" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
