// `codecrane hook`: called by Claude Code's hooks with the event as JSON on stdin.
// It only updates the status file. It prints nothing, because some hook
// events add whatever a hook prints to the agent's context.

import { type Status, updateStatus } from './status.ts';
import { isTestCommand, parseFailures } from './tests.ts';

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The status change a hook event calls for, or null if the event does not concern us. */
export function reduceHook(event: unknown, now: number): Partial<Status> | null {
  if (typeof event !== 'object' || event === null) return null;
  const e = event as Record<string, unknown>;
  switch (e.hook_event_name) {
    case 'UserPromptSubmit':
      return { agentAt: now };
    case 'Stop':
    case 'SessionEnd':
      return { agentAt: null };
    case 'PostToolUse':
    case 'PostToolUseFailure':
      break;
    default:
      return null;
  }

  const patch: Partial<Status> = { agentAt: now };
  const input = (e.tool_input ?? {}) as Record<string, unknown>;
  if (e.tool_name !== 'Bash' || !isTestCommand(text(input.command))) return patch;
  if (e.is_interrupt === true) return patch;

  const failed = e.hook_event_name === 'PostToolUseFailure';
  let output: string;
  if (failed) {
    output = text(e.error);
  } else if (typeof e.tool_response === 'string') {
    output = e.tool_response;
  } else {
    const r = (e.tool_response ?? {}) as Record<string, unknown>;
    output = `${text(r.stdout)}\n${text(r.stderr)}`;
  }

  const count = parseFailures(output);
  if (count !== null) {
    // A run that exited non-zero failed something, even if the summary says zero.
    patch.failingTests = failed ? Math.max(1, count) : count;
  } else if (failed) {
    patch.failingTests = 1;
  }
  return patch;
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

export async function runHook(): Promise<void> {
  // A hook must never get in the agent's way: any failure here is swallowed.
  try {
    const event = JSON.parse(await readStdin()) as Record<string, unknown>;
    const patch = reduceHook(event, Date.now());
    const root = process.env.CLAUDE_PROJECT_DIR || text(event.cwd);
    if (patch !== null && root !== '') await updateStatus(root, patch);
  } catch {
    // Ignored on purpose.
  }
}
