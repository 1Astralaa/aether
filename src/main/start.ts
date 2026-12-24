import { spawn } from 'node:child_process';
import type { Program } from './stores/adapter.js';

/** Starts a program by itself, never through a shell. It carries on when Aether closes. */
export function startProgram({ file, options, folder }: Program): Promise<void> {
  return new Promise((started, failed) => {
    const program = spawn(file, options, { cwd: folder ?? undefined, detached: true, shell: false, stdio: 'ignore' });
    program.once('error', failed);
    program.once('spawn', () => {
      program.unref();
      started();
    });
  });
}
