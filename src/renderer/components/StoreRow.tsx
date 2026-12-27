import { useEffect, useRef, useState, type FormEvent } from 'react';
import { STORE_NAMES, type ActionResult, type ConnectedAccount, type LibraryScan, type StoreAccount, type StoreId, type StorePerson } from '../../shared/home';
import { timeLine } from '../lib/home';
import { personName } from '../lib/people';
import { storeStatus } from '../lib/settings';
import { Avatar } from './People';

interface Props {
  account: StoreAccount;
  scan: LibraryScan;
  now: Date;
  /** `account` is null for the one the store is using, or for every one when disconnecting. */
  connect: (key: string, account: string | null) => Promise<ActionResult>;
  disconnect: (account: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  showInstalled: () => Promise<void>;
  openKeyPage: () => Promise<void>;
}

/** One store in Settings, with the form for connecting it. */
export function StoreRow({ account, scan, now, connect, disconnect, refresh, showInstalled, openKeyPage }: Props) {
  const { store, state, problem, accounts = [], others = [] } = account;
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
          {problem && !accounts.length && <span className="setting-note setting-problem">{problem}</span>}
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
          {state === 'connected' &&
            (accounts.length ? (
              <button type="button" ref={main} className="button" aria-label={open ? `Cancel adding a ${name} account` : `Add another ${name} account`} aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? 'Cancel' : 'Add account'}
              </button>
            ) : (
              <button type="button" ref={main} className="button" aria-label={`Disconnect ${name}`} aria-disabled={busy} onClick={() => run(() => disconnect(null))}>
                Disconnect
              </button>
            ))}
          {(state === 'ready' || state === 'hidden') && (
            <button type="button" ref={main} className={open ? 'button' : 'button button-main'} aria-label={open ? `Cancel connecting ${name}` : `Connect ${name}`} aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Cancel' : 'Connect'}
            </button>
          )}
        </div>
      </div>
      {accounts.length > 0 && (
        <ul className="store-accounts" aria-label={`${name} accounts`}>
          {accounts.map((person) => (
            <AccountRow key={person.id} person={person} store={store} now={now} busy={busy} disconnect={() => run(() => disconnect(person.id))} />
          ))}
        </ul>
      )}
      {open && (state !== 'connected' || accounts.length > 0) && <KeyForm store={store} adding={accounts.length > 0} others={others} connect={connect} openKeyPage={openKeyPage} close={close} />}
    </li>
  );
}

function AccountRow({ person, store, now, busy, disconnect }: { person: ConnectedAccount; store: StoreId; now: Date; busy: boolean; disconnect: () => void }) {
  const label = personName(person, store);
  return (
    <li className="setting">
      <Avatar picture={person.picture} label={label} />
      <p>
        <strong className="person-name">{label}</strong>
        <span className="setting-note">
          {person.inUse && `${STORE_NAMES[store]} is using this one. `}Checked {timeLine(person.checkedAt, now)}.
        </span>
        {person.problem && <span className="setting-note setting-problem">{person.problem}</span>}
      </p>
      <button type="button" className="button" aria-label={`Disconnect ${label}`} aria-disabled={busy} onClick={disconnect}>
        Disconnect
      </button>
    </li>
  );
}

interface KeyFormProps {
  store: StoreId;
  /** Whether another account is connected already. */
  adding: boolean;
  others: StorePerson[];
  connect: Props['connect'];
  openKeyPage: Props['openKeyPage'];
  close: () => void;
}

function KeyForm({ store, adding, others, connect, openKeyPage, close }: KeyFormProps) {
  const name = STORE_NAMES[store];
  const [chosen, setChosen] = useState<string | null>(null);
  // One that has just been signed in to can join the list while this is open.
  const person = others.find(({ id }) => id === chosen) ?? others.find(({ inUse }) => inUse) ?? others[0];
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const nobody = adding && !person;
  useEffect(() => input.current?.focus(), [nobody]);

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
    const result = await connect(key, person?.id ?? null);
    if (result.ok) {
      close();
      return;
    }
    setBusy(false);
    setProblem(result.message);
    input.current?.focus();
  };

  if (nobody) {
    return (
      <p className="key-form" role="status">
        Every {name} account Aether can find on this PC is connected. To add another, sign in to it in {name} on this PC, then come back here.
      </p>
    );
  }

  return (
    <form className="key-form" aria-label={`Connect ${name}`} onSubmit={submit}>
      <p>{name} gives you a key that lets Aether see the games you own. It’s free, but {name} only gives one to accounts that have spent at least $5.</p>
      {others.length > 1 && (
        <fieldset className="key-people">
          <legend>Which account is it for?</legend>
          {others.map((other) => (
            <button key={other.id} type="button" className="chip chip-person" aria-pressed={other.id === person?.id} onClick={() => setChosen(other.id)}>
              <Avatar picture={other.picture} label={personName(other, store)} />
              <span className="person-name">{personName(other, store)}</span>
            </button>
          ))}
        </fieldset>
      )}
      <ol>
        <li>
          <button type="button" className="link" onClick={openKeyPage}>
            Open {name}’s key page
          </button>{' '}
          in your browser, and sign in {person?.name ? <>as {person.name}</> : 'with the account you use on this PC'}. {adding && 'If you’re already signed in as someone else there, sign out first.'}
        </li>
        <li>If it asks for a domain name, type localhost. {name} may ask you to confirm in its phone app.</li>
        <li>Copy the key and paste it here.</li>
      </ol>
      {adding && (
        <p>
          If {person?.name ?? 'this account'} can’t make a key, you can paste the one from your other account instead. That only works if {person?.name ?? 'this account'}’s game details are set to Public in {name}’s privacy settings.
        </p>
      )}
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
        Treat the key like a password. Aether encrypts it with Windows, keeps it and the list of games on this PC, and sends the key only to {name}. Disconnecting deletes both.
      </p>
    </form>
  );
}
