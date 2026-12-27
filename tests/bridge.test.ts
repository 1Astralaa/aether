import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

const asked = vi.hoisted(() => [] as { command: string; values: string[] }[]);
vi.mock('@tauri-apps/api/core', () => ({ invoke: (command: string, values: object = {}) => void asked.push({ command, values: Object.keys(values) }) }));

const camel = (name: string) => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

it('asks the engine for things it has, with the values it wants', async () => {
  vi.stubGlobal('window', {});
  const { rustBridge, rustOverlay, rustPopups, rustUpdates } = await import('../src/renderer/lib/bridge');
  for (const ask of Object.values({ ...rustBridge, ...rustUpdates, ...rustPopups, ...rustOverlay })) (ask as (...values: unknown[]) => void)();
  const engine = readFileSync('src-tauri/src/commands.rs', 'utf8');
  const commands = [...engine.matchAll(/#\[tauri::command\]\nasync fn (\w+)\(([^)]*)\)/g)].map(([, command, values]) => ({
    command,
    // The first two kinds come from Tauri, not from the page.
    values: [...values!.matchAll(/(\w+): (?!AppHandle|WebviewWindow)/g)].map(([, value]) => camel(value!)),
  }));
  const inOrder = <T extends { command?: string }>(all: T[]) => all.toSorted((a, b) => a.command!.localeCompare(b.command!));
  expect(inOrder(asked)).toEqual(inOrder(commands));
  const listed = engine.slice(engine.indexOf('generate_handler!')).match(/\w+(?=,)/g);
  expect(listed?.toSorted()).toEqual(commands.map(({ command }) => command).toSorted());
});

it('gives the installer the same version as the app', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  for (const file of ['src-tauri/Cargo.toml', 'src-tauri/core/Cargo.toml']) expect(readFileSync(file, 'utf8')).toContain(`\nversion = "${version}"\n`);
});
