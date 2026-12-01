// `codecrane init`: connects a project's coding agents to its building.
//
// One hook script is copied into the project, and each agent's own hook
// configuration is pointed at it. Everything can be taken out again with
// --remove, and nothing else in those configuration files is touched.

import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ensureStateDir } from './status.ts';

/** The project's own copy of the hook script, shared by every agent. */
export const HOOK_PATH = '.codecrane/hook.mjs';
export const SKILL_DIR = '.claude/skills/codecrane-blueprint';
/** Where an earlier version kept the hook script. Cleaned up on install and removal. */
const OLD_HOOK_PATH = '.claude/hooks/codecrane.mjs';

/** Marks the hooks this tool owns, so reinstalling and removing touch nothing else. */
const OWNER = 'CodeCrane';
/** The name our hooks carry in Antigravity's configuration, which is keyed by name. */
const ANTIGRAVITY_KEY = 'codecrane';

type Json = Record<string, unknown>;
/** An event to listen to, and a tool matcher where the event takes one. */
type Events = readonly (readonly [string, string | null])[];

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isOurs = (h: unknown): boolean => isObject(h) && h.statusMessage === OWNER;

// --- Claude Code and Codex: { hooks: { Event: [ { matcher?, hooks: [handler] } ] } } ---

/** Drop our hooks from a settings object, leaving everyone else's in place. */
export function removeHooks(settings: Json): Json {
  if (!isObject(settings.hooks)) return settings;
  const hooks: Json = {};
  for (const [event, groups] of Object.entries(settings.hooks)) {
    if (!Array.isArray(groups)) {
      hooks[event] = groups;
      continue;
    }
    const kept = groups
      .map((g) => (isObject(g) && Array.isArray(g.hooks) ? { ...g, hooks: g.hooks.filter((h) => !isOurs(h)) } : g))
      .filter((g) => !(isObject(g) && Array.isArray(g.hooks) && g.hooks.length === 0));
    if (kept.length > 0) hooks[event] = kept;
  }
  const out = { ...settings };
  if (Object.keys(hooks).length > 0) out.hooks = hooks;
  else delete out.hooks;
  return out;
}

/** Add our hooks to a settings object. Safe to repeat: old copies are replaced. */
export function addHooks(settings: Json, command: string, events: Events, extra: Json = {}): Json {
  const out = removeHooks(settings);
  const hooks: Json = isObject(out.hooks) ? { ...out.hooks } : {};
  for (const [event, matcher] of events) {
    const groups = Array.isArray(hooks[event]) ? [...(hooks[event] as unknown[])] : [];
    const handler = { type: 'command', command, timeout: 10, statusMessage: OWNER, ...extra };
    groups.push(matcher === null ? { hooks: [handler] } : { matcher, hooks: [handler] });
    hooks[event] = groups;
  }
  return { ...out, hooks };
}

const CLAUDE_TOOLS = 'Bash|Write|Edit|MultiEdit|NotebookEdit';
const CLAUDE_EVENTS: Events = [
  ['UserPromptSubmit', null],
  ['PostToolUse', CLAUDE_TOOLS],
  ['PostToolUseFailure', CLAUDE_TOOLS],
  ['Stop', null],
  ['SessionEnd', null],
];
// Codex reports a failed command through PostToolUse too, so there is no failure event to add.
const CODEX_EVENTS: Events = [
  ['UserPromptSubmit', null],
  ['PostToolUse', null],
  ['Stop', null],
  ['SessionEnd', null],
];

// --- Antigravity: { name: { Event: [handler] } } ---

export function removeAntigravityHooks(settings: Json): Json {
  const out = { ...settings };
  delete out[ANTIGRAVITY_KEY];
  return out;
}

export function addAntigravityHooks(settings: Json, command: string): Json {
  const handler = { type: 'command', command, timeout: 10 };
  // Antigravity runs hooks in line, so we ask for as few calls as will do: one
  // each time the model is invoked, and one when the agent stops. Its tool
  // events carry no output, so there is nothing to gain from listening to them.
  return { ...settings, [ANTIGRAVITY_KEY]: { PreInvocation: [handler], Stop: [handler] } };
}

// --- The agents ---

export type AgentId = 'claude' | 'codex' | 'antigravity';

interface Agent {
  id: AgentId;
  label: string;
  /** The agent's hook configuration, relative to the project. */
  config: string;
  /** Folders under the user's home that show the agent is installed. */
  traces: readonly string[];
  add(settings: Json, command: string): Json;
  remove(settings: Json): Json;
  /** Something the user has to do themselves after connecting, if anything. */
  after?: string;
}

export const AGENTS: readonly Agent[] = [
  {
    id: 'claude',
    label: 'Claude Code',
    config: '.claude/settings.local.json',
    traces: ['.claude'],
    // Run in the background: the agent never waits for us.
    add: (s, command) => addHooks(s, command, CLAUDE_EVENTS, { async: true }),
    remove: removeHooks,
  },
  {
    id: 'codex',
    label: 'Codex',
    config: '.codex/hooks.json',
    traces: ['.codex'],
    add: (s, command) => addHooks(s, command, CODEX_EVENTS),
    remove: removeHooks,
    after:
      'Codex runs project hooks only after you review them: run /hooks in Codex, or open Settings > Hooks in the app.',
  },
  {
    id: 'antigravity',
    label: 'Antigravity',
    config: '.agents/hooks.json',
    traces: ['.gemini/config', '.gemini/antigravity-cli', '.gemini/antigravity', '.gemini/antigravity-ide'],
    add: addAntigravityHooks,
    remove: removeAntigravityHooks,
    after: 'Antigravity does not pass test output to hooks, so failing tests do not show up as cracks there yet.',
  },
];

export const AGENT_IDS: readonly AgentId[] = AGENTS.map((a) => a.id);

/** The agents installed on this machine, judging by their folders in the home directory. */
export function detectAgents(
  home: string = homedir(),
  exists: (path: string) => boolean = existsSync,
): AgentId[] {
  return AGENTS.filter((a) => a.traces.some((t) => exists(join(home, t)))).map((a) => a.id);
}

export const SKILL = `---
name: codecrane-blueprint
description: Pick the kind of building CodeCrane draws for this project (tower, cabin, factory or prefab) and save it to .codecrane/blueprint.json. Use when the user asks to choose, change or explain their CodeCrane building.
argument-hint: "[tower|cabin|factory|prefab]"
---

CodeCrane draws this project as a building that grows with the code. Your job
is to decide what kind of building it is and write that down.

Type the user asked for, if any: $ARGUMENTS

If that names one of the four types below, use it and skip to step 3.

1. Get a feel for the project. Read the README and the main manifest
   (package.json, pyproject.toml, Cargo.toml, go.mod or similar), and list the
   top-level folders. A few minutes at most; do not read the whole codebase.

2. Choose the type that fits the project's character, not just its size:

   - \`tower\`: a product with many parts and layers that keeps growing. Web
     and mobile apps, platforms, monorepos.
   - \`cabin\`: something small, personal and crafted. A library, a CLI tool,
     a personal site, a hobby project.
   - \`factory\`: something that processes. Backend services, APIs, data
     pipelines, queue workers, compilers, build and infrastructure tooling.
   - \`prefab\`: quick and temporary. A handful of scripts, dotfiles, a
     prototype, an experiment.

3. Write \`.codecrane/blueprint.json\` in the project root, creating the folder
   if needed:

   \`\`\`json
   { "archetype": "cabin", "reason": "One sentence on why, written for the user." }
   \`\`\`

   \`archetype\` must be exactly one of the four names above.

4. Tell the user which building you chose and why, in one or two sentences.
   If CodeCrane is running, the building changes on its own within a second.
`;

/** How the hooks get to run. */
export interface HookSource {
  /** Absolute path of the Node that should run the hook. Hooks run without the user's shell setup. */
  node: string;
  /** The built standalone hook script, or null when running from source. */
  script: string | null;
  /** Command to use when there is no standalone script: this package's own `hook` command. */
  fallback: string;
}

export interface Connection {
  agent: AgentId;
  label: string;
  /** The configuration file that was written or cleaned. */
  config: string;
  after?: string;
}

export interface InitResult {
  agents: Connection[];
  /** The project's copy of the hook script, or null when the hook runs from the package. */
  hook: string | null;
  skill: string | null;
}

/** A path as it should appear inside a hook command line. */
function quoted(path: string): string {
  // Forward slashes work on Windows too, and survive every shell a hook may run in.
  return `"${process.platform === 'win32' ? path.replaceAll('\\', '/') : path}"`;
}

async function readSettings(path: string): Promise<Json> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    return {};
  }
  if (raw.trim() === '') return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    // Never overwrite a file we cannot read back faithfully.
    throw new Error(`${path} is not valid JSON. Fix or remove it, then run init again.`);
  }
  if (!isObject(data)) throw new Error(`${path} does not hold a JSON object.`);
  return data;
}

const pretty = (settings: Json): string => `${JSON.stringify(settings, null, 2)}\n`;

/** The agents whose configuration in this project carries our hooks. */
export async function connectedAgents(root: string): Promise<AgentId[]> {
  const found: AgentId[] = [];
  for (const agent of AGENTS) {
    try {
      const settings = await readSettings(join(root, agent.config));
      if (JSON.stringify(agent.remove(settings)) !== JSON.stringify(settings)) found.push(agent.id);
    } catch {
      // An unreadable file is not a connection.
    }
  }
  return found;
}

/**
 * Connect the given agents to this project.
 *
 * The hook script is copied into the project, so the hooks do not depend on
 * where this package lives: an `npx` cache can be cleared, a global install
 * can move, and the project's hooks still run.
 */
export async function install(root: string, source: HookSource, agents: readonly AgentId[]): Promise<InitResult> {
  // Read every file first, so one that cannot be parsed stops us before anything is written.
  const chosen = AGENTS.filter((a) => agents.includes(a.id));
  const current = new Map<AgentId, Json>();
  for (const agent of chosen) current.set(agent.id, await readSettings(join(root, agent.config)));

  let command = source.fallback;
  let hook: string | null = null;
  if (source.script !== null) {
    hook = join(root, HOOK_PATH);
    await ensureStateDir(root);
    await copyFile(source.script, hook);
    command = `${quoted(source.node)} ${quoted(hook)}`;
  }
  await rm(join(root, OLD_HOOK_PATH), { force: true });
  await rmdir(join(root, '.claude', 'hooks')).catch(() => {});

  const connections: Connection[] = [];
  for (const agent of chosen) {
    const path = join(root, agent.config);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, pretty(agent.add(current.get(agent.id) ?? {}, command)));
    connections.push({ agent: agent.id, label: agent.label, config: path, after: agent.after });
  }

  let skill: string | null = null;
  if (agents.includes('claude')) {
    skill = join(root, SKILL_DIR, 'SKILL.md');
    await mkdir(join(root, SKILL_DIR), { recursive: true });
    await writeFile(skill, SKILL);
  }
  return { agents: connections, hook, skill };
}

/** Disconnect every agent and take the hook script and the skill back out. Other settings stay as they were. */
export async function uninstall(root: string): Promise<InitResult> {
  const connections: Connection[] = [];
  for (const agent of AGENTS) {
    const path = join(root, agent.config);
    if (!existsSync(path)) continue;
    const current = await readSettings(path);
    const cleaned = agent.remove(current);
    if (JSON.stringify(cleaned) === JSON.stringify(current)) continue;
    if (Object.keys(cleaned).length === 0) {
      // Nothing but our hooks was in there. An empty file says nothing, so remove it,
      // and its folder too if that leaves the folder empty.
      await rm(path, { force: true });
      await rmdir(dirname(path)).catch(() => {});
    } else {
      await writeFile(path, pretty(cleaned));
    }
    connections.push({ agent: agent.id, label: agent.label, config: path });
  }
  await rm(join(root, SKILL_DIR), { recursive: true, force: true });
  await rm(join(root, HOOK_PATH), { force: true });
  await rm(join(root, OLD_HOOK_PATH), { force: true });
  // Remove the folders we made only if nothing else lives in them.
  await rmdir(join(root, '.claude', 'hooks')).catch(() => {});
  await rmdir(join(root, '.claude', 'skills')).catch(() => {});
  // Last, the agents' own folders, now that what we kept inside them is gone.
  for (const agent of AGENTS) await rmdir(dirname(join(root, agent.config))).catch(() => {});
  return { agents: connections, hook: join(root, HOOK_PATH), skill: join(root, SKILL_DIR, 'SKILL.md') };
}
