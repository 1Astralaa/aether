import { describe, expect, it } from 'vitest';
import { keepsEscape, pageKey } from '../src/renderer/lib/moving';

const press = (code: string, held: Partial<Parameters<typeof pageKey>[0]> = {}) => pageKey({ code, ctrlKey: true, altKey: false, metaKey: false, shiftKey: false, ...held });

describe('opening pages with the keyboard', () => {
  it('opens the pages in the order of the menu, from either set of numbers', () => {
    expect(['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].map((code) => press(code))).toEqual(['home', 'library', 'store', 'wishlist', 'news']);
    expect(press('Numpad2')).toBe('library');
  });

  it('leaves other keys alone, such as Ctrl with 0 for zoom', () => {
    for (const code of ['Digit0', 'Digit6', 'Digit9', 'KeyA', 'F1']) expect(press(code)).toBeNull();
  });

  it('needs Ctrl by itself, so that typing with AltGr still works', () => {
    expect(press('Digit1', { ctrlKey: false })).toBeNull();
    expect(press('Digit1', { altKey: true })).toBeNull();
    expect(press('Digit1', { shiftKey: true })).toBeNull();
  });
});

describe('Esc while a field has the keyboard', () => {
  it('stays with a field that is in use, but not an empty search', () => {
    expect(keepsEscape(null)).toBe(false);
    expect(keepsEscape({ type: 'text', value: '' })).toBe(true);
    expect(keepsEscape({ type: 'search', value: 'portal' })).toBe(true);
    expect(keepsEscape({ type: 'search', value: '' })).toBe(false);
  });
});
