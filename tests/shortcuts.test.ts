import { describe, expect, it } from 'vitest';
import { pageKey } from '../src/renderer/lib/moving';
import { shortcutColumns } from '../src/renderer/lib/shortcuts';
import { zoomKey } from '../src/renderer/lib/zoom';
import { PAGES } from '../src/renderer/pages/pages';

const rows = (overlay?: Parameters<typeof shortcutColumns>[0]) => shortcutColumns(overlay).flat().flatMap((group) => group.rows);
const keysFor = (does: string) => rows().find((row) => row.does === does)!.ways;
const held = { ctrlKey: true, altKey: false, metaKey: false, shiftKey: false };

describe('the Shortcuts page', () => {
  it('lists the keys that really open each page', () => {
    for (const page of ['home', 'library', 'store', 'wishlist', 'news'] as const) {
      const [[ctrl, number]] = keysFor(PAGES[page].title) as [[string, string]];
      expect(ctrl).toBe('Ctrl');
      expect(pageKey({ code: `Digit${number}`, ...held })).toBe(page);
    }
  });

  it('lists the keys that really zoom', () => {
    // The page shows a proper minus sign, which isn't what the key types.
    const zoom = (does: string) => zoomKey({ key: keysFor(does)[0]![1]!.replace('−', '-'), ...held });
    expect([zoom('Zoom in'), zoom('Zoom out'), zoom('Back to 100%')]).toEqual([1, -1, 'reset']);
  });

  it('shows the overlay as it is set', () => {
    const overlay = (show: boolean, taken = false) => rows({ show, taken, shortcut: 'Ctrl+Shift+O' }).find((row) => row.canChange)!;
    expect(overlay(true)).toMatchObject({ ways: [['Ctrl', 'Shift', 'O']], note: undefined });
    expect(overlay(false)).toMatchObject({ ways: [], note: 'The overlay is turned off.' });
    expect(overlay(true, true).note).toContain('Another program');
    expect(rows().some((row) => row.canChange)).toBe(false);
  });
});
