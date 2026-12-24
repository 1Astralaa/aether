// Makes the Windows app: a folder with Aether.exe that runs without installing anything.
// It uses the download and unzip helpers that come with Electron.
import { cp, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const fromElectron = createRequire(require.resolve('electron/package.json'));
const { downloadArtifact } = fromElectron('@electron/get');
const { extract } = fromElectron('@electron-internal/extract-zip');

const root = path.join(import.meta.dirname, '..');
const out = path.join(root, 'release', 'Aether');
const app = path.join(out, 'resources', 'app');

const zip = await downloadArtifact({
  version: require('electron/package.json').version,
  artifactName: 'electron',
  platform: 'win32',
  arch: 'x64',
  checksums: require('electron/checksums.json'),
});

await rm(out, { recursive: true, force: true });
await extract(zip, { dir: out });
await rename(path.join(out, 'electron.exe'), path.join(out, 'Aether.exe'));
// Without this file, Electron runs the app next to it.
await rm(path.join(out, 'resources', 'default_app.asar'), { force: true });

const { name, version, description, main } = require('../package.json');
await cp(path.join(root, 'dist'), path.join(app, 'dist'), { recursive: true });
await writeFile(path.join(app, 'package.json'), JSON.stringify({ name, productName: 'Aether', version, description, main }, null, 2));

console.log(`Made ${path.join(out, 'Aether.exe')}`);
