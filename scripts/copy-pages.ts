// Copies the built live page into the VS Code extension, which serves it itself.
//
//   node scripts/copy-pages.ts

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'dist');
const to = join(root, 'vscode', 'pages');

if (!existsSync(join(from, 'live.html'))) {
  console.error('The pages are not built. Run `npm run build:pages` first.');
  process.exit(1);
}
rmSync(to, { recursive: true, force: true });
mkdirSync(join(to, 'assets'), { recursive: true });
cpSync(join(from, 'live.html'), join(to, 'live.html'));
// Only the scripts the live page loads; the renderer demo stays out of the extension.
const page = readFileSync(join(from, 'live.html'), 'utf8');
const wanted = new Set([...page.matchAll(/assets\/([\w.-]+)/g)].map((m) => m[1]));
for (const name of [...wanted]) {
  const text = readFileSync(join(from, 'assets', name), 'utf8');
  for (const m of text.matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)) wanted.add(m[1]);
}
for (const name of wanted) cpSync(join(from, 'assets', name), join(to, 'assets', name));
console.log(`vscode/pages: live.html and ${wanted.size} scripts`);
