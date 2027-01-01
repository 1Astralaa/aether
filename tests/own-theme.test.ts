import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dressIn, fromComputed, isLost, readable, warnings } from '../src/renderer/lib/own-theme';
import { contrast, isDark, mix } from '../src/shared/colours';
import { themeToday } from '../src/shared/seasons';
import { DEFAULT_THEME, matchWindows, ownTheme, pickTheme, readThemeChoice, saveOwn, themeInUse, THEMES, withoutOwn, type OwnColours } from '../src/shared/themes';

const night: OwnColours = { bg: '#101820', panel: '#1c2833', ink: '#f2f4f5', mute: '#a9b4bd', pri: '#f2aa4c' };
const paper: OwnColours = { bg: '#fbf7ee', panel: '#efe8d8', ink: '#2b2118', mute: '#62574a', pri: '#9a3412' };
const faint: OwnColours = { bg: '#777777', panel: '#8a8a8a', ink: '#808080', mute: '#7f7f7f', pri: '#7a7a7a' };

describe('colours', () => {
  it('measures contrast as the web’s rules do', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrast('#123456', '#123456')).toBe(1);
  });
  it('reads one the way the browser writes it', () => {
    expect([fromComputed('rgb(255, 255, 255)'), fromComputed('rgb(27, 37, 9)')]).toEqual(['#ffffff', '#1b2509']);
  });
  it('mixes two', () => {
    expect([mix('#000000', '#ffffff', 0), mix('#000000', '#ffffff', 0.5), mix('#0a0b0c', '#ffffff', 1)]).toEqual(['#000000', '#808080', '#ffffff']);
  });
  it('calls a theme dark when its words are the brighter part', () => {
    expect([isDark(night.bg, night.ink), isDark(paper.bg, paper.ink)]).toEqual([true, false]);
  });
});

describe('the owner’s own theme', () => {
  const choice = saveOwn(DEFAULT_THEME, night);

  it('is used once it is saved, and deleting it goes back to Dark or Light', () => {
    expect(themeInUse(choice, false)).toMatchObject({ id: 'own', kind: 'dark', own: night });
    expect(withoutOwn(choice)).toEqual({ ...DEFAULT_THEME, theme: 'dark' });
    expect(withoutOwn(saveOwn(DEFAULT_THEME, paper)).theme).toBe('light');
  });
  it('stays when another theme is chosen', () => {
    const other = pickTheme(choice, THEMES[1]!);
    expect([other.theme, other.own]).toEqual([THEMES[1]!.id, night]);
    expect(pickTheme(other, ownTheme(night)).theme).toBe('own');
  });
  it('moves when it changes from dark to light while matching Windows', () => {
    const matching = saveOwn(matchWindows(DEFAULT_THEME, true, true), night);
    expect([matching.dark, matching.light]).toEqual(['own', DEFAULT_THEME.light]);
    const changed = saveOwn(matching, paper);
    expect([changed.dark, changed.light]).toEqual(['dark', 'own']);
    expect(readThemeChoice(changed)).toEqual(changed);
  });
  it('gives way to a season, then comes back', () => {
    const look = { theme: choice, seasonal: true };
    expect(themeToday(look, true, new Date(2027, 9, 12)).id).not.toBe('own');
    expect(themeToday(look, true, new Date(2027, 5, 12)).id).toBe('own');
  });
  it('is only read if every colour is a real one', () => {
    expect(readThemeChoice(choice)).toEqual(choice);
    for (const bad of ['red', '#FFFFFF', '#fff', '#12345g', '#123456;', 7, undefined]) expect(readThemeChoice({ ...choice, own: { ...night, ink: bad } })).toBeNull();
    expect(readThemeChoice({ ...DEFAULT_THEME, theme: 'own' })).toBeNull();
  });
  it('puts its colours on the page, with words that can be read on its buttons', () => {
    for (const own of [night, paper, { ...night, pri: '#000000' }, { ...paper, pri: '#ffff00' }]) {
      const style = dressIn(ownTheme(own)).style as Record<string, string>;
      expect(contrast(style['--onpri']!, own.pri)).toBeGreaterThanOrEqual(4.5);
      expect(style['--bg']).toBe(own.bg);
    }
    expect(dressIn(THEMES[0]!)).toEqual({ 'data-theme': THEMES[0]!.id });
  });
  it('has the colours that it doesn’t ask for in themes.css', () => {
    const css = readFileSync('src/renderer/styles/themes.css', 'utf8');
    const named = (rule: string) => [...rule.matchAll(/--([a-z0-9-]+):/g)].map(([, name]) => name!);
    const rule = (id: string) => css.split('\n').find((line) => line.startsWith(`[data-theme="${id}"]`))!;
    const given = Object.keys(dressIn(ownTheme(night)).style!).map((name) => name.slice(2));
    for (const kind of ['dark', 'light']) {
      const fixed = rule(`own-${kind}`);
      expect(new Set([...given, ...named(fixed)])).toEqual(new Set([...css.matchAll(/^\[data-theme="dark"\][^}]*\}/gm)].flatMap(([found]) => named(found))));
      expect(fixed).toContain(`color-scheme: ${kind}`);
    }
  });
});

describe('the warning about colours that are hard to read', () => {
  it('says nothing when everything is fine', () => {
    expect([warnings(night), warnings(paper)]).toEqual([[], []]);
  });
  it('says what would be hard to see, and where', () => {
    expect(warnings({ ...night, mute: '#56616b' })).toEqual(['Quiet text would be hard to read on the background and panels.']);
    expect(warnings({ ...night, pri: '#1a2530' })).toEqual(['Main buttons would be hard to tell from the background.']);
    expect(warnings({ ...night, panel: '#8a949c' })[0]).toBe('Text would be hard to read on panels.');
  });
  it('stops a theme with text that almost disappears', () => {
    expect([isLost(faint), isLost(night), isLost({ ...night, mute: night.bg })]).toEqual([true, false, false]);
  });
  it('can be put right, whatever the colours', () => {
    const awkward = [faint, { ...night, panel: '#ffffff' }, { ...paper, panel: '#000000' }, { ...faint, bg: '#000000', panel: '#ffffff' }];
    for (const own of awkward) expect(warnings(readable(own))).toEqual([]);
    expect(readable(night)).toEqual(night);
    // Only what was wrong changes.
    expect(readable({ ...night, mute: '#56616b' })).toEqual({ ...night, mute: expect.any(String) });
  });
});
