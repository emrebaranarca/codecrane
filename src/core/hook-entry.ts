// Entry point of the standalone hook script. `codecrane init` copies the built
// file into a project, so the project's hooks keep working no matter where
// (or whether) the codecrane package itself is installed.

import { runHook } from './hook.ts';

await runHook(import.meta.url);
