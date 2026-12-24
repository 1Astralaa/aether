import type { DatabaseSync } from 'node:sqlite';
import type { ActionResult } from '../shared/home.js';
import { DEFAULT_THEME, readThemeChoice, type ThemeChoice } from '../shared/themes.js';
import { DEFAULT_ZOOM, readZoom } from '../shared/zoom.js';

/**
 * The owner's choices. If the database can't be opened it is left as it is,
 * and Aether carries on with choices that last until it closes.
 */
export class Settings {
  private currentTheme: ThemeChoice;
  private currentZoom: number;

  constructor(private readonly db: DatabaseSync | null) {
    this.currentTheme = readThemeChoice(this.read('theme')) ?? DEFAULT_THEME;
    this.currentZoom = readZoom(this.read('zoom')) ?? DEFAULT_ZOOM;
  }

  get theme(): ThemeChoice {
    return this.currentTheme;
  }

  get zoom(): number {
    return this.currentZoom;
  }

  saveTheme(choice: ThemeChoice): ActionResult {
    this.currentTheme = choice;
    return this.save('theme', choice)
      ? { ok: true, message: '' }
      : { ok: false, message: 'Aether couldn’t save your theme, so it will only last until you close Aether. Close it, open it again, then choose the theme once more.' };
  }

  saveZoom(percent: number): ActionResult {
    this.currentZoom = percent;
    return this.save('zoom', percent)
      ? { ok: true, message: '' }
      : { ok: false, message: 'Aether couldn’t save your zoom, so it will only last until you close Aether. Close it, open it again, then set the zoom once more.' };
  }

  private save(key: string, value: unknown): boolean {
    try {
      if (!this.db) throw new Error('No database.');
      this.db
        .prepare('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
        .run(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  private read(key: string): unknown {
    try {
      const row = this.db?.prepare('SELECT value FROM setting WHERE key = ?').get(key);
      return row ? JSON.parse(String(row.value)) : null;
    } catch {
      return null;
    }
  }
}
