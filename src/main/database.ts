import { DatabaseSync } from 'node:sqlite';

/** Each one runs once, in order. Never change or remove one that has been released: add another. */
const MIGRATIONS = [
  // 1: settings
  'CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT',
];

/** Opens Aether's database, bringing an older one up to date. */
export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  try {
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
