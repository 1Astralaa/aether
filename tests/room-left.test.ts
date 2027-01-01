import { describe, expect, it } from 'vitest';
import { fitsSomewhere, roomLine, sizeLine } from '../src/renderer/lib/library';

const GB = 1024 ** 3;
const size = (gb: number) => ({ bytes: gb * GB, downloadBytes: null });
const drives = [{ name: 'C:', freeBytes: 18.2 * GB }, { name: 'D:', freeBytes: 412.6 * GB }];

describe('the room beside Install', () => {
  it('warns about the drives a game won’t fit on', () => {
    expect(roomLine(size(10), drives)).toEqual({ free: 'Free space: 18.2 GB on C: and 412.6 GB on D:', warning: null });
    expect(roomLine(size(24.3), drives)?.warning).toBe('It needs about 24.3 GB, so it won’t fit on C.');
    expect(roomLine(size(500), drives)?.warning).toBe('It needs about 500.0 GB, so it won’t fit on any drive until you make room.');
    expect(roomLine(size(24.3), drives.slice(0, 1))?.warning).toBe('It needs about 24.3 GB, so it won’t fit until you make room.');
  });

  it('never warns when something isn’t known', () => {
    expect(roomLine(null, drives)?.warning).toBeNull();
    expect(roomLine(size(500), [])).toBeNull();
    expect([fitsSomewhere(null, drives), fitsSomewhere(size(500), []), fitsSomewhere(size(500), drives), fitsSomewhere(size(400), drives)]).toEqual([true, true, false, true]);
  });

  it('counts a big drive in TB', () => {
    expect(sizeLine(1862.6 * GB)).toBe('1.8 TB');
  });
});
