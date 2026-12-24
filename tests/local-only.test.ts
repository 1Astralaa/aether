import { describe, expect, it } from 'vitest';
import { isLocal } from '../src/main/local-only';

const dev = 'http://127.0.0.1:5173/';

describe('isLocal', () => {
  it('allows Aether’s own files', () => {
    expect(isLocal('file:///C:/Aether/index.html', null)).toBe(true);
    expect(isLocal('data:image/png;base64,AA', null)).toBe(true);
  });
  it.each(['https://store.steampowered.com/', 'http://example.com', 'ws://example.com', 'file://server/share/a.png', 'http://127.0.0.1:5173/', 'nonsense'])(
    'refuses %s',
    (address) => expect(isLocal(address, null)).toBe(false),
  );
  it('allows only the exact development server while developing', () => {
    expect(isLocal('ws://127.0.0.1:5173/?token=1', dev)).toBe(true);
    expect(isLocal('http://127.0.0.1:9999/', dev)).toBe(false);
    expect(isLocal('http://127.0.0.1:5173.example.com/', dev)).toBe(false);
  });
});
