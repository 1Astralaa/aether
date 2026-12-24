import { readFile, stat } from 'node:fs/promises';

/** Steam's text format: quoted names, each followed by a quoted value or a group in braces. */
export type VdfGroup = Map<string, string | VdfGroup>;

const MAX_DEPTH = 32;
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const TOKEN = /\s+|\/\/[^\n]*|"((?:[^"\\]|\\[\s\S])*)"|([{}])/y;

/** Names are matched in lower case, because Steam has changed their capitals over time. Throws if the text is damaged. */
export function parseVdf(text: string): VdfGroup {
  const root: VdfGroup = new Map();
  const stack = [root];
  let name: string | null = null;
  TOKEN.lastIndex = text.startsWith('\uFEFF') ? 1 : 0;

  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) throw new Error(`Unexpected text at character ${at}.`);
    const [, quoted, brace] = match;
    const group = stack[stack.length - 1]!;
    if (quoted !== undefined) {
      const value = quoted.replace(/\\([\s\S])/g, (_all, char: string) => (char === 'n' ? '\n' : char === 't' ? '\t' : char));
      if (name === null) {
        name = value.toLowerCase();
      } else {
        group.set(name, value);
        name = null;
      }
    } else if (brace === '{') {
      if (name === null) throw new Error('A group has no name.');
      if (stack.length > MAX_DEPTH) throw new Error('Too many groups inside each other.');
      const inner: VdfGroup = new Map();
      group.set(name, inner);
      stack.push(inner);
      name = null;
    } else if (brace === '}') {
      if (name !== null || stack.length === 1) throw new Error('A group ends in the wrong place.');
      stack.pop();
    }
  }
  if (name !== null || stack.length > 1) throw new Error('The file ends too early.');
  return root;
}

export async function readVdf(file: string): Promise<VdfGroup> {
  if ((await stat(file)).size > MAX_FILE_SIZE) throw new Error('The file is too large.');
  return parseVdf(await readFile(file, 'utf8'));
}

export function group(from: VdfGroup, name: string): VdfGroup | null {
  const value = from.get(name);
  return value instanceof Map ? value : null;
}

export function text(from: VdfGroup, name: string): string | null {
  const value = from.get(name);
  return typeof value === 'string' ? value : null;
}
