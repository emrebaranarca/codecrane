// `codecrane test -- <command>`: runs a test command and records how it went.
//
// This is how failing tests reach the building when the coding agent's hooks
// cannot tell us (Antigravity passes no command output to hooks), or when
// there is no agent at all and a person is running the tests.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { updateStatus } from './status.ts';
import { parseFailures } from './tests.ts';

/** How much of the output's end is kept for reading the summary. Runners print it last. */
const TAIL_BYTES = 256 * 1024;

/**
 * The project a command run in `start` belongs to: the nearest folder above
 * it that CodeCrane already knows, else the nearest git repository, else
 * `start` itself.
 */
export function findProject(start: string, exists: (path: string) => boolean = existsSync): string {
  for (const marker of ['.codecrane', '.git']) {
    let dir = start;
    for (;;) {
      if (exists(join(dir, marker))) return dir;
      const up = dirname(dir);
      if (up === dir) break;
      dir = up;
    }
  }
  return start;
}

/** An argument as the Windows shell needs it: quoted if it holds a space or anything else special. */
export function winQuote(arg: string): string {
  if (/^[\w@%+=:,./\\-]+$/.test(arg)) return arg;
  return `"${arg.replaceAll('"', '\\"')}"`;
}

/** Failing tests, from what a run printed and how it exited. */
export function failuresFrom(output: string, exitCode: number | null): number {
  const counted = parseFailures(output);
  // A run that exited non-zero failed something, even if no summary says so.
  if (counted !== null) return exitCode === 0 ? counted : Math.max(1, counted);
  return exitCode === 0 ? 0 : 1;
}

/**
 * Run a test command as given, passing its output and exit code straight
 * through, and record the number of failing tests for the project.
 */
export async function runTests(command: string[], cwd: string, root: string): Promise<number> {
  const env = { ...process.env };
  // Our pipe would make most runners drop their colors. Ask for them if we have a terminal.
  if (process.stdout.isTTY && env.NO_COLOR === undefined && env.FORCE_COLOR === undefined) {
    env.FORCE_COLOR = '1';
  }
  const options = { cwd, env, stdio: ['inherit', 'pipe', 'pipe'] as ['inherit', 'pipe', 'pipe'] };
  // On Windows, commands like npm are .cmd files that only a shell can start, and
  // a shell needs the arguments quoted. Elsewhere the command runs exactly as given.
  const child =
    process.platform === 'win32'
      ? spawn(command.map(winQuote).join(' '), { ...options, shell: true })
      : spawn(command[0], command.slice(1), options);

  let tail = '';
  const keep = (chunk: Buffer): void => {
    tail = (tail + chunk.toString('utf8')).slice(-TAIL_BYTES);
  };
  child.stdout.on('data', (chunk: Buffer) => {
    process.stdout.write(chunk);
    keep(chunk);
  });
  child.stderr.on('data', (chunk: Buffer) => {
    process.stderr.write(chunk);
    keep(chunk);
  });

  let started = true;
  const code = await new Promise<number | null>((resolve) => {
    child.once('error', (err) => {
      started = false;
      process.stderr.write(`codecrane: could not run ${command[0]}: ${err.message}\n`);
      resolve(127);
    });
    child.once('close', (exit) => resolve(exit));
  });
  // A command that never started says nothing about the tests. Leave the count as it was.
  if (started) await updateStatus(root, { failingTests: failuresFrom(tail, code) });
  // Killed by a signal: there is no exit code to pass on, so report failure.
  return code ?? 1;
}
