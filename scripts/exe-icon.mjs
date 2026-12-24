// Puts Aether's icon into the Windows program, in place of the one Electron comes with.
// It writes over the pictures already there, so nothing else in the file moves.

const ICON = 3;
const ICON_GROUP = 14;

/** The pictures in an .ico file, by width. */
export function readIcon(ico) {
  const pictures = new Map();
  for (let i = 0; i < ico.readUInt16LE(4); i++) {
    const entry = 6 + 16 * i;
    const start = ico.readUInt32LE(entry + 12);
    pictures.set(ico[entry] || 256, ico.subarray(start, start + ico.readUInt32LE(entry + 8)));
  }
  return pictures;
}

/** Every icon record in the program: its type, its number, and where its size and contents are. */
function findIcons(exe) {
  const header = exe.readUInt32LE(0x3c);
  if (exe.toString('latin1', header, header + 4) !== 'PE\0\0') throw new Error('That isn’t a Windows program.');
  const optional = header + 24;
  if (exe.readUInt16LE(optional) !== 0x20b) throw new Error('That isn’t a 64-bit Windows program.');
  const sections = optional + exe.readUInt16LE(header + 20);

  const toOffset = (address) => {
    for (let i = 0; i < exe.readUInt16LE(header + 6); i++) {
      const section = sections + 40 * i;
      const start = exe.readUInt32LE(section + 12);
      if (address >= start && address < start + exe.readUInt32LE(section + 16)) return address - start + exe.readUInt32LE(section + 20);
    }
    throw new Error('Part of the program is missing.');
  };

  // The records are in folders: type, then number, then language.
  const root = toOffset(exe.readUInt32LE(optional + 128));
  const found = [];
  const walk = (folder, path) => {
    const count = exe.readUInt16LE(folder + 12) + exe.readUInt16LE(folder + 14);
    for (let i = 0; i < count; i++) {
      const id = exe.readUInt32LE(folder + 16 + 8 * i);
      const target = exe.readUInt32LE(folder + 20 + 8 * i);
      if (path.length === 0 && id !== ICON && id !== ICON_GROUP) continue;
      if (target >= 0x80000000) {
        walk(root + (target - 0x80000000), [...path, id]);
      } else {
        const record = root + target;
        found.push({ type: path[0], number: path[1], sizeAt: record + 4, start: toOffset(exe.readUInt32LE(record)) });
      }
    }
  };
  walk(root, []);
  return found;
}

/** Changes `exe`, a Buffer holding the whole program. */
export function setExeIcon(exe, ico) {
  const pictures = readIcon(ico);
  const icons = findIcons(exe);
  const groups = icons.filter(({ type }) => type === ICON_GROUP);
  if (!groups.length) throw new Error('The program has no icon to replace.');
  for (const group of groups) {
    for (let i = 0; i < exe.readUInt16LE(group.start + 4); i++) {
      const entry = group.start + 6 + 14 * i;
      const width = exe[entry] || 256;
      const picture = pictures.get(width);
      const slot = icons.find(({ type, number }) => type === ICON && number === exe.readUInt16LE(entry + 12));
      if (!picture || !slot) throw new Error(`There is no ${width}-pixel icon.`);
      const room = exe.readUInt32LE(slot.sizeAt);
      if (picture.length > room) throw new Error(`The ${width}-pixel icon is ${picture.length} bytes, but there is only room for ${room}.`);
      exe.fill(0, slot.start, slot.start + room);
      picture.copy(exe, slot.start);
      exe.writeUInt32LE(picture.length, slot.sizeAt);
      exe.writeUInt32LE(picture.length, entry + 8);
    }
  }
}
