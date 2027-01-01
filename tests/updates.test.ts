import { describe, expect, it } from 'vitest';
import { gameUpdates, updateLine, updateNote } from '../src/renderer/lib/updates';

const game = { kind: 'game' as const, installedFrom: ['steam' as const] };

describe('games that need an update', () => {
  it('says an update is going in only while its store is working on it', () => {
    const waiting = [{ id: 'steam:1', store: 'steam' as const }, { id: 'steam:2', store: 'steam' as const }];
    const found = gameUpdates(waiting, [{ id: 'steam:1', store: 'steam', status: 'downloading' }, { id: 'steam:2', store: 'steam', status: 'paused' }]);
    expect([...found]).toEqual([['steam:1', { stores: ['steam'], going: true }], ['steam:2', { stores: ['steam'], going: false }]]);
  });

  it('puts both copies of one game together', () => {
    const found = gameUpdates([{ id: 'steam:1', store: 'steam' }, { id: 'steam:1', store: 'epic' }], []);
    expect(found.get('steam:1')).toEqual({ stores: ['steam', 'epic'], going: false });
  });

  it('names the store only when another copy could be played', () => {
    const update = { stores: ['epic' as const], going: false };
    expect(updateLine(update, game)).toBe('Update needed');
    expect(updateLine(update, { installedFrom: ['steam', 'epic'] })).toBe('Update needed on Epic');
    expect(updateLine({ ...update, going: true }, game)).toBe('Updating now');
  });

  it('says what it means for playing', () => {
    expect(updateNote({ stores: ['steam'], going: false }, game)).toBe('Steam has an update for this game. When you press Play, it’s updated first, so it can take a while to start.');
    expect(updateNote({ stores: ['epic'], going: false }, { ...game, installedFrom: ['steam', 'epic'] })).toBe('Epic has an update for this game. If you play that copy, it’s updated first, so it can take a while to start.');
    expect(updateNote({ stores: ['steam'], going: true }, { ...game, kind: 'app' })).toBe('Steam is updating this app. You can open it once that’s done.');
  });
});
