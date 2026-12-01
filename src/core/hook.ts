// The hook: called by a coding agent's hooks with the event as JSON on stdin.
// It only updates the status file. It prints nothing, because some agents add
// whatever a hook prints to the model's context.
//
// Three agents call it, each in its own dialect:
//   Claude Code   hook_event_name, tool_name "Bash", output in tool_response,
//                 and a separate PostToolUseFailure event for failed commands
//   Codex         the same names, but one PostToolUse for success and failure
//   Antigravity   hookEventName, toolCall.name "run_command", and no output at all
// readEvent turns all three into one small shape.

import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Status, updateStatus } from './status.ts';
import { isTestCommand, parseFailures } from './tests.ts';

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A shell command the agent ran, as far as the agent tells us. */
export interface ShellRun {
  command: string;
  /** What it printed. Empty when the agent does not pass output to hooks. */
  output: string;
  /** True when the agent says the command failed. */
  failed: boolean;
  interrupted: boolean;
}

/** What a hook event means to us, whichever agent sent it. */
export interface Signal {
  kind: 'working' | 'stopped';
  shell?: ShellRun;
}

/** Every string inside a value, one per line. For tool output whose shape is not documented. */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (isObject(v)) for (const x of Object.values(v)) strings(x, out);
  return out;
}

/** True if a tool result carries an exit code other than zero. */
function exitedNonZero(v: unknown): boolean {
  if (!isObject(v)) return false;
  for (const [key, value] of Object.entries(v)) {
    if (/^exit_?(code|status)$/i.test(key) && typeof value === 'number') return value !== 0;
    if (isObject(value) && exitedNonZero(value)) return true;
  }
  return false;
}

/** Claude Code and Codex. */
function fromSnakeCase(e: Json): Signal | null {
  switch (e.hook_event_name) {
    case 'UserPromptSubmit':
      return { kind: 'working' };
    case 'Stop':
    case 'SessionEnd':
      return { kind: 'stopped' };
    case 'PostToolUse':
    case 'PostToolUseFailure':
      break;
    default:
      return null;
  }
  const input = isObject(e.tool_input) ? e.tool_input : {};
  const command = text(input.command);
  if (e.tool_name !== 'Bash' || command === '') return { kind: 'working' };

  const failure = e.hook_event_name === 'PostToolUseFailure';
  const response = e.tool_response;
  let output: string;
  if (failure) {
    output = text(e.error);
  } else if (isObject(response) && ('stdout' in response || 'stderr' in response)) {
    output = `${text(response.stdout)}\n${text(response.stderr)}`;
  } else {
    output = strings(response).join('\n');
  }
  return {
    kind: 'working',
    shell: {
      command,
      output,
      failed: failure || exitedNonZero(response),
      interrupted: e.is_interrupt === true,
    },
  };
}

/** Antigravity. */
function fromCamelCase(e: Json): Signal | null {
  switch (e.hookEventName) {
    case 'PreInvocation':
    case 'PostInvocation':
    // Antigravity gives a hook the command line but neither its output nor its
    // exit code: a failing test run arrives with an empty error. So a tool call
    // tells us the agent is at work and nothing about tests.
    case 'PostToolUse':
      return { kind: 'working' };
    case 'Stop':
      // While a continuation is pending the agent is about to carry on.
      return e.fullyIdle === false ? { kind: 'working' } : { kind: 'stopped' };
    default:
      return null;
  }
}

/** Read a hook event from any supported agent. Null if it does not concern us. */
export function readEvent(event: unknown): Signal | null {
  if (!isObject(event)) return null;
  if (typeof event.hook_event_name === 'string') return fromSnakeCase(event);
  if (typeof event.hookEventName === 'string') return fromCamelCase(event);
  return null;
}

/** The status change a hook event calls for, or null if the event does not concern us. */
export function reduceHook(event: unknown, now: number): Partial<Status> | null {
  const signal = readEvent(event);
  if (signal === null) return null;
  if (signal.kind === 'stopped') return { agentAt: null };

  const patch: Partial<Status> = { agentAt: now };
  const run = signal.shell;
  if (run === undefined || run.interrupted || !isTestCommand(run.command)) return patch;

  const count = parseFailures(run.output);
  if (count !== null) {
    // A run the agent calls failed did fail something, even if the summary says zero.
    patch.failingTests = run.failed ? Math.max(1, count) : count;
  } else if (run.failed) {
    patch.failingTests = 1;
  }
  return patch;
}

/**
 * The project a hook event belongs to.
 *
 * The surest answer is the hook script's own location: `codecrane init` puts
 * it at `<project>/.codecrane/hook.mjs`. Failing that, what the agent says.
 */
export function projectRoot(
  event: unknown,
  env: NodeJS.ProcessEnv,
  script: string | null,
): string {
  if (script !== null && basename(dirname(script)) === '.codecrane') return dirname(dirname(script));
  if (env.CLAUDE_PROJECT_DIR) return env.CLAUDE_PROJECT_DIR;
  if (isObject(event)) {
    const paths = event.workspacePaths;
    if (Array.isArray(paths) && typeof paths[0] === 'string') return paths[0];
    return text(event.cwd);
  }
  return '';
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

/** `from` is the URL of the script being run, when it is the standalone hook script. */
export async function runHook(from: string | null = null): Promise<void> {
  // A hook must never get in the agent's way: any failure here is swallowed.
  try {
    const event: unknown = JSON.parse(await readStdin());
    const patch = reduceHook(event, Date.now());
    const root = projectRoot(event, process.env, from === null ? null : fileURLToPath(from));
    if (patch !== null && root !== '') await updateStatus(root, patch);
  } catch {
    // Ignored on purpose.
  }
}
