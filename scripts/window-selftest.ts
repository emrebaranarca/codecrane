// Runs the floating window's built-in self-test against a real service.
// The window appears in the corner for a few seconds while it checks itself.
//
//   npm run test:window            the build this platform uses
//   npm run test:window -- tauri   the Tauri build (also runs on macOS)

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/core/server.ts';
import { windowProgram, windowUrl } from '../src/core/window.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The window has this long to finish before it is treated as hung. */
const TIMEOUT_MS = 60_000;

const program = windowProgram(process.platform, process.argv[2] ?? process.env.CODECRANE_WINDOW);
if (program === null) {
  console.error('The floating window is not built. Run `npm run build:window` or `npm run build:window:tauri`.');
  process.exit(1);
}
const staticDir = join(root, 'dist');
if (!existsSync(join(staticDir, 'live.html'))) {
  console.error('The page is not built. Run `npm run build` first.');
  process.exit(1);
}

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

console.log(`Testing the ${program.kind} window: ${program.path}\n`);
const server = await startServer({ root, staticDir, port: 4790 });
const child = spawn(program.path, ['--url', windowUrl(server.url), '--self-test'], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
let out = '';
child.stdout.on('data', (chunk: Buffer) => {
  out += chunk.toString('utf8');
});
const timer = setTimeout(() => {
  console.error(`The window did not finish within ${TIMEOUT_MS / 1000} seconds. Stopping it.`);
  child.kill();
}, TIMEOUT_MS);
const code = await new Promise<number | null>((resolve) => child.once('exit', resolve));
clearTimeout(timer);
await server.close();

const line = out.split('\n').find((l) => l.includes('"event":"selftest"'));
if (line === undefined) {
  console.error(`The window exited (code ${code}) without reporting.`);
  process.exit(1);
}
const result = JSON.parse(line) as { ok: boolean; checks: Check[] };
for (const c of result.checks) {
  const detail = c.ok || c.detail === '' ? '' : ` (${decodeURIComponent(c.detail)})`;
  console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}${detail}`);
}
const failed = result.checks.filter((c) => !c.ok).length;
console.log(`\n${result.checks.length - failed} of ${result.checks.length} window checks passed.`);
process.exit(result.ok && code === 0 ? 0 : 1);
