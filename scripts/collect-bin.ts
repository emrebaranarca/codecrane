// Copies whichever window programs have been built into bin/, laid out the
// way the published package carries them. Run before packing.
//
//   node scripts/collect-bin.ts
//
// A release gathers all three platforms this way: each one is built on its own
// system, then the files are brought together before publishing.

import { chmodSync, copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shippedPath, windowPath } from '../src/core/window.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// On macOS the package ships the Swift window; elsewhere, the Tauri one.
const kind = process.platform === 'darwin' ? 'swift' : 'tauri';
const from = windowPath(kind, process.platform, root);
const to = shippedPath(process.platform, process.arch, root);

if (!existsSync(from)) {
  const build = kind === 'swift' ? 'npm run build:window' : 'npm run build:window:tauri';
  console.error(`No window program at ${from}. Run \`${build}\` first.`);
  process.exit(1);
}
mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
chmodSync(to, 0o755);
console.log(`${to} (${Math.round(statSync(to).size / 1024)} KB)`);
