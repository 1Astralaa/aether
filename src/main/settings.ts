import type { DatabaseSync } from 'node:sqlite';
import type { ActionResult } from '../shared/home.js';
import { DEFAULT_THEME, readThemeChoice, type ThemeChoice } from '../shared/themes.js';
import { openDatabase } from './database.js';

/**
 * The owner's choices. If the database can't be opened it is left as it is,
 * and Aether carries on with choices that last until it closes.
 */
export class Settings {
  private readonly db: DatabaseSync | null;
  private current: ThemeChoice;

  constructor(file: string) {
    this.db = open(file);
    this.current = this.readTheme() ?? DEFAULT_THEME;
  }

  get theme(): ThemeChoice {
    return this.current;
  }

  saveTheme(choice: ThemeChoice): ActionResult {
    this.current = choice;
    try {
      if (!this.db) throw new Error('No database.');
      this.db
        .prepare('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
        .run('theme', JSON.stringify(choice));
      return { ok: true, message: '' };
    } catch {
      return { ok: false, message: 'Aether couldn’t save your theme, so it will only last until you close Aether. Close it, open it again, then choose the theme once more.' };
    }
  }

  private readTheme(): ThemeChoice | null {
    try {
      const row = this.db?.prepare('SELECT value FROM setting WHERE key = ?').get('theme');
      return row ? readThemeChoice(JSON.parse(String(row.value))) : null;
    } catch {
      return null;
    }
  }
}

function open(file: string): DatabaseSync | null {
  try {
    return openDatabase(file);
  } catch {
    return null;
  }
}
