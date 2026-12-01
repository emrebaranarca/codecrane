// Where this package's own files are. The same code runs from source (as
// TypeScript, during development) and from the built package, and the two
// lay their files out differently, so nothing may assume its own location.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder holding this package's package.json. */
export function packageRoot(from: string = import.meta.url): string {
  let dir = dirname(from.startsWith('file:') ? fileURLToPath(from) : from);
  for (;;) {
    if (existsSync(join(dir, 'package.json'))) return dir;
    const up = dirname(dir);
    if (up === dir) throw new Error('codecrane: could not find its own package folder.');
    dir = up;
  }
}

/** The built pages the local service serves. */
export function pagesDir(root: string = packageRoot()): string {
  return join(root, 'dist');
}

/** The self-contained hook script, present once the package is built. */
export function hookScript(root: string = packageRoot()): string {
  return join(root, 'lib', 'hook.mjs');
}
