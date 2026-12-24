import type { DatabaseSync } from 'node:sqlite';
import type { ActivityEntry } from '../../shared/home.js';

/** The list of every connection Aether has made, kept in its database. */
export class ActivityLog {
  constructor(private readonly db: DatabaseSync | null) {}

  /** Adds a connection that is about to be made. Call what it returns once the result is known. */
  start(reason: string, address: string): (result: 'worked' | 'failed') => void {
    const { db } = this;
    if (!db) throw new Error('Aether couldn’t open its activity list, so it didn’t connect.');
    const { lastInsertRowid } = db
      .prepare('INSERT INTO activity (at, reason, address) VALUES (?, ?, ?)')
      .run(new Date().toISOString(), reason, address);
    return (result) => {
      try {
        db.prepare('UPDATE activity SET result = ? WHERE id = ?').run(result, lastInsertRowid);
      } catch {
        // The connection is still listed, without its result.
      }
    };
  }

  /** Newest first. */
  list(): ActivityEntry[] {
    try {
      const rows = this.db?.prepare('SELECT id, at, reason, address, result FROM activity ORDER BY id DESC').all() ?? [];
      return rows.map((row) => ({
        id: Number(row.id),
        at: String(row.at),
        reason: String(row.reason),
        address: String(row.address),
        failed: row.result === 'failed',
      }));
    } catch {
      return [];
    }
  }
}
