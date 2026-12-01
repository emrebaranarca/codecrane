// Runs the extension inside a real editor and checks that it works.
//
//   npm run test:vscode                     VS Code (downloaded if CODECRANE_EDITOR is not set)
//   CODECRANE_EDITOR=/path/to/editor ...    an installed VS Code, Cursor, Antigravity IDE, ...
//
// An editor window opens on a throwaway project for about half a minute.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTests } from '@vscode/test-electron';

const here = dirname(fileURLToPath(import.meta.url));

// A short path: the editor's socket lives under the user-data folder and has a length limit.
const sandbox = mkdtempSync(join(tmpdir(), 'cc-'));
const project = join(sandbox, 'proj');
mkdirSync(join(project, 'src'), { recursive: true });
writeFileSync(join(project, 'src', 'a.js'), 'const a = 1;\nconst b = 2;\nconst c = 3;\nmodule.exports = { a, b, c };\n');
writeFileSync(
  join(project, 'math.test.js'),
  "const test = require('node:test');\nconst assert = require('node:assert');\n" +
    "test('adds', () => assert.equal(1 + 1, 2));\ntest('is broken on purpose', () => assert.equal(1 + 1, 3));\n",
);

let code = 0;
try {
  await runTests({
    vscodeExecutablePath: process.env.CODECRANE_EDITOR || undefined,
    extensionDevelopmentPath: join(here, '..'),
    extensionTestsPath: join(here, 'suite.cjs'),
    launchArgs: [
      project,
      '--disable-extensions',
      '--disable-workspace-trust',
      '--skip-welcome',
      '--skip-release-notes',
      `--user-data-dir=${join(sandbox, 'user')}`,
      `--extensions-dir=${join(sandbox, 'ext')}`,
    ],
  });
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  code = 1;
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
process.exit(code);
