import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../src/main/database';
import { ActivityLog } from '../src/main/net/activity';
import { NetworkGate } from '../src/main/net/gate';

const ADDRESS = 'https://store.example/prices?key=secret';

function setUp(send = vi.fn(async (_url: URL, _options: RequestInit) => new Response('ok'))) {
  const activity = new ActivityLog(openDatabase(':memory:'));
  return { activity, send, gate: new NetworkGate(activity, send) };
}

describe('while Offline', () => {
  it('starts that way and refuses every request', async () => {
    const { gate, send, activity } = setUp();
    expect(gate.online).toBe(false);
    await expect(gate.request(ADDRESS, 'Checked prices')).rejects.toThrow('Offline');
    expect(send).not.toHaveBeenCalled();
    expect(activity.list()).toEqual([]);
  });

  it('refuses again after going back Offline', async () => {
    const { gate, send } = setUp();
    gate.setOnline(true);
    gate.setOnline(false);
    await expect(gate.request(ADDRESS, 'Checked prices')).rejects.toThrow('Offline');
    expect(send).not.toHaveBeenCalled();
  });

  it('never reaches a real server, but does once Online', async () => {
    let visits = 0;
    const server = createServer((_request, response) => {
      visits += 1;
      response.end('hello');
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address() as AddressInfo;
    // The gate insists on https, so this swaps in the test server at the last step.
    const gate = new NetworkGate(new ActivityLog(openDatabase(':memory:')), (_url, options) => fetch(`http://127.0.0.1:${port}/`, options));
    try {
      await expect(gate.request(ADDRESS, 'Checked prices')).rejects.toThrow('Offline');
      expect(visits).toBe(0);
      gate.setOnline(true);
      expect(await (await gate.request(ADDRESS, 'Checked prices')).text()).toBe('hello');
      expect(visits).toBe(1);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

describe('going Offline partway', () => {
  it('stops a request that is waiting', async () => {
    const { gate, activity } = setUp(
      vi.fn((_url: URL, { signal }: RequestInit) => new Promise<Response>((_done, fail) => signal!.addEventListener('abort', () => fail(signal!.reason)))),
    );
    gate.setOnline(true);
    const request = gate.request(ADDRESS, 'Checked prices');
    gate.setOnline(false);
    await expect(request).rejects.toThrow('went Offline');
    expect(activity.list()).toMatchObject([{ failed: true }]);
  });

  it('stops an answer that is still arriving', async () => {
    const server = createServer((_request, response) => void response.write('the first part'));
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address() as AddressInfo;
    const gate = new NetworkGate(new ActivityLog(openDatabase(':memory:')), (_url, options) => fetch(`http://127.0.0.1:${port}/`, options));
    try {
      gate.setOnline(true);
      const response = await gate.request(ADDRESS, 'Checked prices');
      const rest = response.text();
      gate.setOnline(false);
      await expect(rest).rejects.toThrow('went Offline');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

describe('while Online', () => {
  it('lists each connection, newest first, without anything private from the address', async () => {
    const { gate, activity } = setUp();
    gate.setOnline(true);
    await gate.request(ADDRESS, 'Checked prices');
    await gate.request('https://api.example/games', 'Synced your library');
    expect(activity.list()).toMatchObject([
      { reason: 'Synced your library', address: 'api.example', failed: false },
      { reason: 'Checked prices', address: 'store.example', failed: false },
    ]);
  });

  it('refuses addresses that aren’t secure, and never follows a redirect', async () => {
    const { gate, send, activity } = setUp();
    gate.setOnline(true);
    await expect(gate.request('http://store.example/', 'Checked prices')).rejects.toThrow('secure');
    expect(activity.list()).toEqual([]);
    await gate.request(ADDRESS, 'Checked prices');
    expect(send.mock.calls[0]![1].redirect).toBe('error');
  });

  it('doesn’t connect if the connection can’t be listed', async () => {
    const send = vi.fn(async () => new Response('ok'));
    const gate = new NetworkGate(new ActivityLog(null), send);
    gate.setOnline(true);
    await expect(gate.request(ADDRESS, 'Checked prices')).rejects.toThrow('activity list');
    expect(send).not.toHaveBeenCalled();
  });
});

it('has no other way out: only the gate’s folder uses anything that can connect', () => {
  const connects =
    /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bdownloadURL\b|['"](node:)?(https?|http2|net|tls|dgram|dns)(\/promises)?['"]|import\s*\{[^}]*\bnet\b[^}]*\}\s*from\s*'electron'/;
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file));
  const found = files.filter((file) => connects.test(readFileSync(path.join('src', file), 'utf8')));
  expect(found).toEqual([path.join('main', 'net', 'gate.ts')]);
});
