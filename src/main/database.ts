import { DatabaseSync } from 'node:sqlite';

/** Each one runs once, in order. Never change or remove one that has been released: add another. */
const MIGRATIONS = [
  // 1: settings
  'CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT',
  // 2: every connection made. The result is empty until it is known.
  'CREATE TABLE activity (id INTEGER PRIMARY KEY, at TEXT NOT NULL, reason TEXT NOT NULL, address TEXT NOT NULL, result TEXT) STRICT',
  // 3: games for sale and their prices in pounds
  'CREATE TABLE price (store TEXT NOT NULL, store_id TEXT NOT NULL, name TEXT NOT NULL, pence INTEGER NOT NULL, page TEXT NOT NULL, picture TEXT, checked_at TEXT NOT NULL, PRIMARY KEY (store, store_id)) STRICT',
  // 4: how far through each store's list Aether has got. Prices from before this have no place in it, so they are fetched again.
  'CREATE TABLE store_progress (store TEXT PRIMARY KEY, next_page INTEGER NOT NULL, more INTEGER NOT NULL, checked_at TEXT NOT NULL) STRICT; DELETE FROM price',
  // 5: what a store says about a game, as JSON
  'CREATE TABLE about (store TEXT NOT NULL, store_id TEXT NOT NULL, value TEXT NOT NULL, checked_at TEXT NOT NULL, PRIMARY KEY (store, store_id)) STRICT',
  // 6: connected stores, with each key encrypted by Windows, the games they say the owner has, and stores whose games are hidden
  `CREATE TABLE account (store TEXT PRIMARY KEY, secret BLOB NOT NULL, account_id TEXT NOT NULL, checked_at TEXT NOT NULL) STRICT;
   CREATE TABLE owned (store TEXT NOT NULL, store_id TEXT NOT NULL, name TEXT NOT NULL, minutes INTEGER, minutes_two_weeks INTEGER, last_played TEXT, PRIMARY KEY (store, store_id)) STRICT;
   CREATE TABLE hidden_store (store TEXT PRIMARY KEY) STRICT`,
  // 7: the sale on at each store, as JSON
  'CREATE TABLE news (store TEXT PRIMARY KEY, value TEXT NOT NULL, checked_at TEXT NOT NULL) STRICT',
];

/** Opens Aether's database, bringing an older one up to date. */
export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  try {
    // Blanks what is deleted, so a disconnected store's key doesn't linger in the file.
    db.exec('PRAGMA secure_delete = ON');
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
    if (version > MIGRATIONS.length) throw new Error('This database was made by a newer version of Aether.');
    for (const [i, change] of MIGRATIONS.entries()) {
      if (i < version) continue;
      db.exec(`BEGIN; ${change}; PRAGMA user_version = ${i + 1}; COMMIT`);
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** The same, but null if it can't be opened. The file is left as it is. */
export function tryOpenDatabase(file: string): DatabaseSync | null {
  try {
    return openDatabase(file);
  } catch {
    return null;
  }
}
