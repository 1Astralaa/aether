import { useEffect, useRef, useState, type FormEvent } from 'react';
import { STORE_NAMES, type ActionResult, type LibraryScan, type StoreAccount } from '../../shared/home';
import { storeStatus } from '../lib/settings';

interface Props {
  account: StoreAccount;
  scan: LibraryScan;
  now: Date;
  connect: (key: string) => Promise<ActionResult>;
  disconnect: () => Promise<void>;
  refresh: () => Promise<void>;
  showInstalled: () => Promise<void>;
  openKeyPage: () => Promise<void>;
}

/** One store in Settings, with the form for connecting it. */
export function StoreRow({ account, scan, now, connect, disconnect, refresh, showInstalled, openKeyPage }: Props) {
  const { store, state, problem } = account;
  const name = STORE_NAMES[store];
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const main = useRef<HTMLButtonElement>(null);

  /** Buttons are swapped when the state changes, so keep the keyboard in this row. */
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    await work();
    setBusy(false);
    main.current?.focus();
  };

  const close = () => {
    setOpen(false);
    main.current?.focus();
  };

  return (
    <li>
      <div className="setting setting-store">
        <p>
          <strong>{name}</strong> <span>{storeStatus(account, scan, now)}</span>
          {problem && <span className="setting-note setting-problem">{problem}</span>}
        </p>
        <div className="setting-buttons">
          {state === 'connected' && (
            <button type="button" className="button" aria-label={`Refresh ${name}`} aria-disabled={busy} onClick={() => run(refresh)}>
              Refresh
            </button>
          )}
          {state === 'hidden' && (
            <button type="button" className="button" aria-label={`Show installed ${name} games`} aria-disabled={busy} onClick={() => run(showInstalled)}>
              Show installed games
            </button>
          )}
          {state === 'connected' && (
            <button type="button" ref={main} className="button" aria-label={`Disconnect ${name}`} aria-disabled={busy} onClick={() => run(disconnect)}>
              Disconnect
            </button>
          )}
          {(state === 'ready' || state === 'hidden') && (
            <button type="button" ref={main} className={open ? 'button' : 'button button-main'} aria-label={open ? `Cancel connecting ${name}` : `Connect ${name}`} aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Cancel' : 'Connect'}
            </button>
          )}
        </div>
      </div>
      {open && state !== 'connected' && <KeyForm name={name} connect={connect} openKeyPage={openKeyPage} close={close} />}
    </li>
  );
}

function KeyForm({ name, connect, openKeyPage, close }: { name: string; connect: Props['connect']; openKeyPage: Props['openKeyPage']; close: () => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!key.trim()) {
      setProblem('Paste your key first.');
      input.current?.focus();
      return;
    }
    setBusy(true);
    setProblem('');
    const result = await connect(key);
    if (result.ok) {
      close();
      return;
    }
    setBusy(false);
    setProblem(result.message);
    input.current?.focus();
  };

  return (
    <form className="key-form" aria-label={`Connect ${name}`} onSubmit={submit}>
      <p>{name} gives you a key that lets Aether see the games you own. It’s free, but {name} only gives one to accounts that have spent at least $5.</p>
      <ol>
        <li>
          <button type="button" className="link" onClick={openKeyPage}>
            Open {name}’s key page
          </button>{' '}
          in your browser, and sign in with the account you use on this PC.
        </li>
        <li>If it asks for a domain name, type localhost. {name} may ask you to confirm in its phone app.</li>
        <li>Copy the key and paste it here.</li>
      </ol>
      <label htmlFor="store-key">{name} key</label>
      <div className="key-line">
        <input
          id="store-key"
          ref={input}
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          value={key}
          aria-invalid={problem !== ''}
          aria-describedby="key-problem key-note"
          onChange={(event) => setKey(event.target.value)}
        />
        <button type="submit" className="button button-main" aria-disabled={busy}>
          {busy ? 'Checking' : 'Connect'}
        </button>
      </div>
      <p id="key-problem" role="alert" className="key-problem">
        {problem}
      </p>
      <p id="key-note">
        Treat the key like a password. Aether encrypts it with Windows, keeps it and your list of games on this PC, and sends the key only to {name}. Disconnecting deletes both.
      </p>
    </form>
  );
}
