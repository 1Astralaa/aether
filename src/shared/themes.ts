export type ThemeKind = 'dark' | 'light';

/** `bg` and `mute` are repeated from themes.css because the window's own buttons need them. A test keeps them the same. */
export const THEMES = [
  { id: 'dark', name: 'Dark', note: 'Neutral greys', kind: 'dark', bg: '#181818', mute: '#ababab' },
  { id: 'black', name: 'Black', note: 'Pure black, good for OLED', kind: 'dark', bg: '#000000', mute: '#a6a6a6' },
  { id: 'first-light', name: 'First Light', note: 'Deep blue and soft orange', kind: 'dark', bg: '#1b2559', mute: '#b9c4ea' },
  { id: 'ocean', name: 'Ocean', note: 'Deep teal and bright cyan', kind: 'dark', bg: '#0b2530', mute: '#9fc3cd' },
  { id: 'forest', name: 'Forest', note: 'Dark pine and fresh leaf', kind: 'dark', bg: '#13231b', mute: '#a6c2b1' },
  { id: 'plum', name: 'Plum', note: 'Dark berry and soft pink', kind: 'dark', bg: '#26142b', mute: '#cbacd2' },
  { id: 'ember', name: 'Ember', note: 'Charred brown and coral', kind: 'dark', bg: '#241511', mute: '#d2b0a3' },
  { id: 'high-contrast', name: 'High contrast', note: 'White and yellow on black', kind: 'dark', bg: '#000000', mute: '#ffffff' },
  { id: 'light', name: 'Light', note: 'Clean white', kind: 'light', bg: '#ffffff', mute: '#626262' },
  { id: 'paper', name: 'Paper', note: 'Warm, easy for reading', kind: 'light', bg: '#f4ecdc', mute: '#645441' },
  { id: 'mist', name: 'Mist', note: 'Pale blue and deep blue', kind: 'light', bg: '#ecf2f8', mute: '#4a5d6e' },
  { id: 'rose', name: 'Rose', note: 'Blush and raspberry', kind: 'light', bg: '#fceef0', mute: '#754a54' },
] as const satisfies { id: string; name: string; note: string; kind: ThemeKind; bg: string; mute: string }[];

export type Theme = (typeof THEMES)[number];
export type ThemeId = Theme['id'];

export interface ThemeChoice {
  matchWindows: boolean;
  /** Used when not matching Windows. */
  theme: ThemeId;
  /** Used when matching Windows. */
  dark: ThemeId;
  light: ThemeId;
}

export const DEFAULT_THEME: ThemeChoice = { matchWindows: false, theme: 'dark', dark: 'dark', light: 'light' };

const findTheme = (id: unknown, kind?: ThemeKind) => THEMES.find((theme) => theme.id === id && (!kind || theme.kind === kind));

/** Checks a choice from the interface or the database. Null if any of it is wrong. */
export function readThemeChoice(value: unknown): ThemeChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const { matchWindows, theme, dark, light } = value as Record<string, unknown>;
  const [any, darkOne, lightOne] = [findTheme(theme), findTheme(dark, 'dark'), findTheme(light, 'light')];
  if (typeof matchWindows !== 'boolean' || !any || !darkOne || !lightOne) return null;
  return { matchWindows, theme: any.id, dark: darkOne.id, light: lightOne.id };
}

export function themeInUse(choice: ThemeChoice, windowsIsDark: boolean): Theme {
  const id = !choice.matchWindows ? choice.theme : windowsIsDark ? choice.dark : choice.light;
  return findTheme(id) ?? THEMES[0];
}

export function pickTheme(choice: ThemeChoice, { id, kind }: Theme): ThemeChoice {
  return { ...choice, theme: id, [kind]: id };
}

/** Turning this on or off keeps the theme on screen, where Windows allows it. */
export function matchWindows(choice: ThemeChoice, on: boolean, windowsIsDark: boolean): ThemeChoice {
  return { ...pickTheme(choice, themeInUse(choice, windowsIsDark)), matchWindows: on };
}
