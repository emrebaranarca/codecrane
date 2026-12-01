// A note in the project saying "CodeCrane is running here", so a second start
// does not open a second building and `codecrane stop` knows whom to stop.

import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ensureStateDir } from './status.ts';

export const RUN_PATH = '.codecrane/run.json';

export interface Run {
  pid: number;
  port: number;
  url: string;
}

/** True while a process with this id exists. */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM means it exists but belongs to someone else.
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export function parseRun(text: string): Run | null {
  try {
    const data = JSON.parse(text) as Record<string, unknown> | null;
    if (typeof data !== 'object' || data === null) return null;
    const { pid, port, url } = data;
    if (!Number.isInteger(pid) || !Number.isInteger(port) || typeof url !== 'string') return null;
    return { pid: pid as number, port: port as number, url };
  } catch {
    return null;
  }
}

/** The running instance for this project, or null. A note left by a dead process is cleaned up. */
export async function readRun(root: string): Promise<Run | null> {
  let text: string;
  try {
    text = await readFile(join(root, RUN_PATH), 'utf8');
  } catch {
    return null;
  }
  const run = parseRun(text);
  if (run !== null && isAlive(run.pid)) return run;
  await clearRun(root);
  return null;
}

export async function writeRun(root: string, run: Run): Promise<void> {
  await ensureStateDir(root);
  await writeFile(join(root, RUN_PATH), `${JSON.stringify(run)}\n`);
}

export async function clearRun(root: string): Promise<void> {
  await rm(join(root, RUN_PATH), { force: true });
}
