import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { tryOpenDatabase } from '../src/main/database';
import { Settings } from '../src/main/settings';
import { zoomKey } from '../src/renderer/lib/zoom';
import { DEFAULT_ZOOM, readZoom, stepZoom, ZOOM_LEVELS } from '../src/shared/zoom';
import { newFolder } from './fixtures';

const openSettings = (file: string) => new Settings(tryOpenDatabase(file));

describe('remembering the zoom', () => {
  it('starts at 100%, then keeps the last choice after closing, apart from the theme', async () => {
    const file = path.join(await newFolder(), 'aether.db');
    const first = openSettings(file);
    expect(first.zoom).toBe(100);
    expect(first.saveZoom(150)).toEqual({ ok: true, message: '' });
    expect(openSettings(file).zoom).toBe(150);
    expect(openSettings(file).theme).toEqual(first.theme);
  });
  it('uses 100% if the saved zoom makes no sense', async () => {
    const file = path.join(await newFolder(), 'aether.db');
    openSettings(file).saveZoom(150);
    const db = new DatabaseSync(file);
    for (const value of ['not json', 'null', '0', '100000', '"150"']) {
      db.prepare('UPDATE setting SET value = ?').run(value);
      expect(openSettings(file).zoom).toBe(DEFAULT_ZOOM);
    }
    db.close();
  });
  it('says when the zoom won’t last', () => {
    const settings = new Settings(null);
    expect(settings.saveZoom(125)).toEqual({ ok: false, message: expect.stringContaining('couldn’t save') });
    expect(settings.zoom).toBe(125);
  });
});

it('steps up and down, and stops at each end', () => {
  expect(stepZoom(100, 1)).toBe(110);
  expect(stepZoom(100, -1)).toBe(90);
  expect(stepZoom(ZOOM_LEVELS[0]!, -1)).toBe(ZOOM_LEVELS[0]);
  expect(stepZoom(ZOOM_LEVELS.at(-1)!, 1)).toBe(ZOOM_LEVELS.at(-1));
});

it('refuses sizes that aren’t steps', () => {
  for (const bad of [0, -100, 101, NaN, Infinity, '100', null, undefined]) expect(readZoom(bad)).toBeNull();
});

it('only answers to Ctrl with +, - and 0', () => {
  const press = (key: string, held = {}) => zoomKey({ key, ctrlKey: true, altKey: false, metaKey: false, ...held });
  expect(['+', '=', '-', '0'].map((key) => press(key))).toEqual([1, 1, -1, 'reset']);
  expect(press('a')).toBeNull();
  expect(press('+', { ctrlKey: false })).toBeNull();
  // AltGr counts as Ctrl and Alt together, and types symbols on some keyboards.
  expect(press('0', { altKey: true })).toBeNull();
});
