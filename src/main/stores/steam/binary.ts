import type { VdfGroup } from './vdf.js';

/**
 * Steam's binary version of its text format, used for achievements. Each value is a byte for its kind,
 * a name that ends with a zero byte, then the value. A group runs until its end byte.
 */
const GROUP = 0;
const TEXT = 1;
const INTEGER = 2;
const FLOAT = 3;
const GROUP_END = 8;
const MAX_DEPTH = 32;
/** Kinds Aether has no use for, and how many bytes to pass over. */
const SKIPPED: Record<number, number> = { 4: 4, 6: 4, 7: 8, 10: 8 };

/** Gives the same result as `parseVdf`, with numbers written out as text. Throws if the file is damaged. */
export function parseBinary(file: Buffer): VdfGroup {
  const root: VdfGroup = new Map();
  const stack = [root];
  let at = 0;
  const readText = () => {
    const stop = file.indexOf(0, at);
    if (stop < 0) throw new Error('Some text never ends.');
    const value = file.toString('utf8', at, stop);
    at = stop + 1;
    return value;
  };

  while (stack.length) {
    const kind = file.readUInt8(at++);
    if (kind === GROUP_END) {
      stack.pop();
      continue;
    }
    const name = readText().toLowerCase();
    const group = stack[stack.length - 1]!;
    if (kind === GROUP) {
      if (stack.length > MAX_DEPTH) throw new Error('Too many groups inside each other.');
      const inner: VdfGroup = new Map();
      group.set(name, inner);
      stack.push(inner);
    } else if (kind === TEXT) {
      group.set(name, readText());
    } else if (kind === INTEGER || kind === FLOAT) {
      group.set(name, String(kind === INTEGER ? file.readInt32LE(at) : file.readFloatLE(at)));
      at += 4;
    } else {
      const size = SKIPPED[kind];
      if (size === undefined) throw new Error(`Unknown kind of value: ${kind}.`);
      at += size;
    }
  }
  return root;
}
