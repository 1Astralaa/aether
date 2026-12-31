import type { DatabaseSync } from 'node:sqlite';
import { STORE_NAMES, type AccountCheck, type ActionResult, type StoreAccount, type StoreId } from '../shared/home.js';
import type { NetworkGate } from './net/gate.js';
import { AccountProblem, type OwnedGame, type StoreAdapter } from './stores/adapter.js';

const WAIT = 30_000;
/** How long a store's list of owned games is used before asking for it again. */
export const KEEP_FOR = 6 * 60 * 60 * 1000;
/** How long to leave a store alone after it didn't work. */
export const TRY_AGAIN = 15 * 60 * 1000;

/** Windows' own encryption, tied to the person signed in to this PC. */
export interface Vault {
  encrypt(words: string): Promise<Buffer>;
  decrypt(bytes: Buffer): Promise<string>;
}

interface SavedAccount {
  secret: Buffer;
  accountId: string;
  checkedAt: string;
}

/** The stores the owner has connected, and the games those stores say they own. */
export class Accounts {
  private readonly problems = new Map<StoreId, string>();
  private readonly failedAt = new Map<StoreId, number>();
  /** One thing at a time, so two checks can't overwrite each other. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly db: DatabaseSync | null,
    private readonly gate: NetworkGate,
    private readonly adapters: StoreAdapter[],
    private readonly vault: Vault,
    private readonly now: () => number = Date.now,
  ) {}

  /** What to show for each store. Never holds the key. */
  list(): StoreAccount[] {
    return (['steam', 'epic', 'gog', 'xbox'] as const).map((store) => {
      const saved = this.saved(store);
      const state = saved ? 'connected' : this.isHidden(store) ? 'hidden' : this.adapters.some(({ id, account }) => id === store && account) ? 'ready' : 'unavailable';
      return { store, state, checkedAt: saved?.checkedAt ?? null, problem: this.problems.get(store) ?? null };
    });
  }

  /** Checks a key with the store and saves it only if it works. */
  connect(store: StoreId, key: string): Promise<ActionResult> {
    return this.inTurn(async () => {
      const name = STORE_NAMES[store];
      const source = this.adapters.find(({ id }) => id === store)?.account;
      if (!source) return { ok: false, message: `Aether can’t connect to ${name} yet.` };
      if (!this.gate.online) return { ok: false, message: `Aether is Offline. Switch it to Online at the top, then connect ${name}.` };
      try {
        const secret = source.readKey(key);
        const accountId = await source.findAccountId();
        const games = await this.ask(store, secret, accountId);
        let sealed: Buffer;
        try {
          sealed = await this.vault.encrypt(secret);
        } catch {
          return { ok: false, message: 'Windows couldn’t encrypt the key, so Aether didn’t save it. Restart your PC, then try again.' };
        }
        this.save(store, { secret: sealed, accountId }, games);
        return { ok: true, message: `${name} is connected. ${games.length} ${games.length === 1 ? 'game' : 'games'} found in your account.` };
      } catch (error) {
        return { ok: false, message: this.explain(store, error) };
      }
    });
  }

  /** Deletes the saved key and list, and hides the store's games. Works at once, even while a check is running. */
  disconnect(store: StoreId): ActionResult {
    const name = STORE_NAMES[store];
    const { db } = this;
    try {
      if (!db) throw new Error('No database.');
      inOneGo(db, () => {
        db.prepare('DELETE FROM account WHERE store = ?').run(store);
        db.prepare('DELETE FROM owned WHERE store = ?').run(store);
        db.prepare('INSERT OR IGNORE INTO hidden_store (store) VALUES (?)').run(store);
      });
    } catch {
      return { ok: false, message: `Aether couldn’t delete its saved ${name} key. Close Aether, open it again, then disconnect ${name} once more.` };
    }
    this.forget(store);
    return { ok: true, message: `${name} disconnected. Aether deleted its key and hid its games. Nothing was uninstalled.` };
  }

  /** Brings back games found on this PC, without connecting. */
  showInstalled(store: StoreId): ActionResult {
    try {
      if (!this.db) throw new Error('No database.');
      this.db.prepare('DELETE FROM hidden_store WHERE store = ?').run(store);
      return { ok: true, message: `Showing the ${STORE_NAMES[store]} games installed on this PC.` };
    } catch {
      return { ok: false, message: 'Aether couldn’t save that. Close Aether, open it again, then try once more.' };
    }
  }

  /** Gets each connected store's list again if it's old, or now if `force` is true. */
  refresh(force: boolean): Promise<AccountCheck> {
    return this.inTurn(async () => {
      const problems: string[] = [];
      let checked = false;
      for (const { id: store } of this.adapters) {
        const saved = this.saved(store);
        if (!saved || !this.gate.online || !(force || this.isDue(store, saved))) continue;
        try {
          let key: string;
          try {
            key = await this.vault.decrypt(saved.secret);
          } catch {
            throw new AccountProblem(`Windows couldn’t unlock the saved ${STORE_NAMES[store]} key. Disconnect ${STORE_NAMES[store]}, then connect it again.`);
          }
          const games = await this.ask(store, key, saved.accountId);
          // It may have been disconnected while the store was answering.
          if (!this.saved(store)?.secret.equals(saved.secret)) continue;
          this.save(store, saved, games);
          checked = true;
        } catch (error) {
          // Going Offline or disconnecting partway isn't a problem with the store.
          if (!this.gate.online || !this.saved(store)) continue;
          const problem = this.explain(store, error);
          this.problems.set(store, problem);
          this.failedAt.set(store, this.now());
          problems.push(problem);
        }
      }
      return { checked, ok: !problems.length, message: problems.join(' ') };
    });
  }

  owned(store: StoreId): OwnedGame[] {
    try {
      const rows = this.db?.prepare('SELECT store_id, name, minutes, minutes_two_weeks, last_played FROM owned WHERE store = ? ORDER BY rowid').all(store) ?? [];
      return rows.map((row) => ({
        storeId: String(row.store_id),
        name: String(row.name),
        minutesPlayed: row.minutes === null ? null : Number(row.minutes),
        minutesTwoWeeks: row.minutes_two_weeks === null ? null : Number(row.minutes_two_weeks),
        lastPlayed: row.last_played === null ? null : String(row.last_played),
      }));
    } catch {
      return [];
    }
  }

  isHidden(store: StoreId): boolean {
    try {
      return this.db?.prepare('SELECT 1 FROM hidden_store WHERE store = ?').get(store) !== undefined;
    } catch {
      return false;
    }
  }

  private ask(store: StoreId, key: string, accountId: string): Promise<OwnedGame[]> {
    const { account } = this.adapters.find(({ id }) => id === store)!;
    return account!.ownedGames(
      (address, headers) => this.gate.request(address, `Checked your ${STORE_NAMES[store]} games`, { headers, signal: AbortSignal.timeout(WAIT) }),
      key,
      accountId,
    );
  }

  /** Only ever uses words written here or by an adapter, because another error's words could hold the key. */
  private explain(store: StoreId, error: unknown): string {
    if (error instanceof AccountProblem) return error.message;
    if (!this.gate.online) return 'Aether went Offline before it finished. Switch to Online, then try again.';
    return `${STORE_NAMES[store]} couldn’t be reached. Check your internet connection, then try again.`;
  }

  private isDue(store: StoreId, { checkedAt }: SavedAccount): boolean {
    const within = (since: number, limit: number) => this.now() - since >= 0 && this.now() - since < limit;
    return !within(Date.parse(checkedAt), KEEP_FOR) && !within(this.failedAt.get(store) ?? NaN, TRY_AGAIN);
  }

  private saved(store: StoreId): SavedAccount | null {
    try {
      const row = this.db?.prepare('SELECT secret, account_id, checked_at FROM account WHERE store = ?').get(store);
      return row ? { secret: Buffer.from(row.secret as Uint8Array), accountId: String(row.account_id), checkedAt: String(row.checked_at) } : null;
    } catch {
      return null;
    }
  }

  private save(store: StoreId, { secret, accountId }: Pick<SavedAccount, 'secret' | 'accountId'>, games: OwnedGame[]): void {
    const { db } = this;
    // The gate has already refused to connect without a database.
    if (!db) return;
    inOneGo(db, () => {
      db.prepare(
        `INSERT INTO account (store, secret, account_id, checked_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (store) DO UPDATE SET secret = excluded.secret, account_id = excluded.account_id, checked_at = excluded.checked_at`,
      ).run(store, secret, accountId, new Date(this.now()).toISOString());
      db.prepare('DELETE FROM hidden_store WHERE store = ?').run(store);
      db.prepare('DELETE FROM owned WHERE store = ?').run(store);
      const add = db.prepare('INSERT INTO owned (store, store_id, name, minutes, minutes_two_weeks, last_played) VALUES (?, ?, ?, ?, ?, ?)');
      for (const game of games) add.run(store, game.storeId, game.name, game.minutesPlayed, game.minutesTwoWeeks, game.lastPlayed);
    });
    this.forget(store);
  }

  private forget(store: StoreId): void {
    this.problems.delete(store);
    this.failedAt.delete(store);
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => {});
    return result;
  }
}

/** All of the changes, or none of them. */
function inOneGo(db: DatabaseSync, change: () => void): void {
  db.exec('BEGIN');
  try {
    change();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
