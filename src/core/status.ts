// What the agent's hooks tell the site: failing tests, and whether the agent is at work.
// Kept in a file so it needs no running service and survives restarts.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const STATUS_PATH = '.codecrane/status.json';

/** An agent that has not been heard from for this long is treated as gone. */
export const AGENT_STALE_MS = 10 * 60 * 1000;

export interface Status {
  failingTests: number;
  /** When the agent was last seen working, in epoch milliseconds. Null once it has stopped. */
  agentAt: number | null;
}

const EMPTY: Status = { failingTests: 0, agentAt: null };

export function parseStatus(text: string): Status {
  try {
    const data = JSON.parse(text) as Record<string, unknown> | null;
    if (typeof data !== 'object' || data === null) return { ...EMPTY };
    const failing = data.failingTests;
    const at = data.agentAt;
    return {
      failingTests:
        typeof failing === 'number' && Number.isFinite(failing) && failing > 0
          ? Math.floor(failing)
          : 0,
      agentAt: typeof at === 'number' && Number.isFinite(at) ? at : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

export async function readStatus(root: string): Promise<Status> {
  try {
    return parseStatus(await readFile(join(root, STATUS_PATH), 'utf8'));
  } catch {
    return { ...EMPTY };
  }
}

/** What in `.codecrane/` is this machine's runtime state. The blueprint beside it is meant to be committed. */
export const STATE_IGNORE = 'status.json\nstatus.json.*\nrun.json\nrun.log\nhook.mjs\n';

/** Create `.codecrane/` and keep its runtime files out of git. Returns the folder. */
export async function ensureStateDir(root: string): Promise<string> {
  const dir = join(root, '.codecrane');
  await mkdir(dir, { recursive: true });
  const ignore = join(dir, '.gitignore');
  // Hooks call this on every tool use. Only touch the file when it is wrong.
  const current = await readFile(ignore, 'utf8').catch(() => null);
  if (current !== STATE_IGNORE) await writeFile(ignore, STATE_IGNORE);
  return dir;
}

/** Merge a change into the project's status file. */
export async function updateStatus(root: string, patch: Partial<Status>): Promise<void> {
  const dir = await ensureStateDir(root);
  const next = { ...(await readStatus(root)), ...patch };
  // Write to the side and rename, so a reader never sees half a file.
  const tmp = join(dir, `status.json.${process.pid}`);
  await writeFile(tmp, `${JSON.stringify(next)}\n`);
  await rename(tmp, join(root, STATUS_PATH));
}

export function agentActive(s: Status, now: number): boolean {
  return s.agentAt !== null && now - s.agentAt < AGENT_STALE_MS;
}
