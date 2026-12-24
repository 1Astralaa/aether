// Runs Aether while working on it: the interface reloads as files change.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);

const compiled = spawnSync(process.execPath, [require.resolve('typescript/package.json').replace('package.json', 'bin/tsc'), '-p', 'tsconfig.main.json'], { stdio: 'inherit' });
if (compiled.status !== 0) process.exit(compiled.status ?? 1);

const server = await createServer({ configFile: 'vite.config.mts' });
await server.listen();

const app = spawn(require('electron'), ['.'], {
  stdio: 'inherit',
  env: { ...process.env, AETHER_DEV_URL: 'http://127.0.0.1:5173/' },
});
app.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
