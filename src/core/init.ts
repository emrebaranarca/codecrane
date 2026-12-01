// `codecrane init`: connects a project's Claude Code sessions to its site.
//
// It adds hooks to the project's personal settings file and a skill the agent
// uses to pick the building type. Both can be taken out again with --remove.

import { copyFile, mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const SETTINGS_PATH = '.claude/settings.local.json';
export const SKILL_DIR = '.claude/skills/codecrane-blueprint';
/** The project's own copy of the hook script. */
export const HOOK_PATH = '.claude/hooks/codecrane.mjs';

/** Marks the hooks this tool owns, so reinstalling and removing touch nothing else. */
const OWNER = 'CodeCrane';
const TOOLS = 'Bash|Write|Edit|MultiEdit|NotebookEdit';
/** Events we listen to, and the tool matcher for those that take one. */
const EVENTS: [string, string | null][] = [
  ['UserPromptSubmit', null],
  ['PostToolUse', TOOLS],
  ['PostToolUseFailure', TOOLS],
  ['Stop', null],
  ['SessionEnd', null],
];

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isOurs = (h: unknown): boolean => isObject(h) && h.statusMessage === OWNER;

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
export function addHooks(settings: Json, command: string): Json {
  const out = removeHooks(settings);
  const hooks: Json = isObject(out.hooks) ? { ...out.hooks } : {};
  for (const [event, matcher] of EVENTS) {
    const groups = Array.isArray(hooks[event]) ? [...(hooks[event] as unknown[])] : [];
    // Run in the background: the agent never waits for us.
    const handler = { type: 'command', command, async: true, timeout: 10, statusMessage: OWNER };
    groups.push(matcher === null ? { hooks: [handler] } : { matcher, hooks: [handler] });
    hooks[event] = groups;
  }
  return { ...out, hooks };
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

export interface InitResult {
  settings: string;
  skill: string;
  /** The project's copy of the hook script, or null when the hook runs from the package. */
  hook: string | null;
}

/** How the hooks get to run. */
export interface HookSource {
  /** Absolute path of the Node that should run the hook. Hooks run without the user's shell setup. */
  node: string;
  /** The built standalone hook script, or null when running from source. */
  script: string | null;
  /** Command to use when there is no standalone script: this package's own `hook` command. */
  fallback: string;
}

/** A path as it should appear inside a hook command line. */
function quoted(path: string): string {
  // Forward slashes work on Windows too, and survive every shell a hook may run in.
  return `"${process.platform === 'win32' ? path.replaceAll('\\', '/') : path}"`;
}

/** True when this project's settings already carry our hooks. */
export async function isConnected(root: string): Promise<boolean> {
  try {
    const settings = await readSettings(join(root, SETTINGS_PATH));
    return JSON.stringify(removeHooks(settings)) !== JSON.stringify(settings);
  } catch {
    return false;
  }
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

/**
 * Install the hooks and the skill into a project.
 *
 * The hook script is copied into the project, so the hooks do not depend on
 * where this package lives: an `npx` cache can be cleared, a global install
 * can move, and the project's hooks still run.
 */
export async function install(root: string, source: HookSource): Promise<InitResult> {
  let command = source.fallback;
  let hook: string | null = null;
  if (source.script !== null) {
    hook = join(root, HOOK_PATH);
    await mkdir(join(root, '.claude', 'hooks'), { recursive: true });
    await copyFile(source.script, hook);
    command = `${quoted(source.node)} ${quoted(hook)}`;
  }

  const settingsPath = join(root, SETTINGS_PATH);
  const next = addHooks(await readSettings(settingsPath), command);
  await mkdir(join(root, '.claude'), { recursive: true });
  await writeFile(settingsPath, `${JSON.stringify(next, null, 2)}\n`);

  const skillPath = join(root, SKILL_DIR, 'SKILL.md');
  await mkdir(join(root, SKILL_DIR), { recursive: true });
  await writeFile(skillPath, SKILL);
  return { settings: settingsPath, skill: skillPath, hook };
}

/** Take the hooks, the hook script and the skill back out. Other settings are left as they were. */
export async function uninstall(root: string): Promise<InitResult> {
  const settingsPath = join(root, SETTINGS_PATH);
  const current = await readSettings(settingsPath);
  if (Object.keys(current).length > 0) {
    await writeFile(settingsPath, `${JSON.stringify(removeHooks(current), null, 2)}\n`);
  }
  await rm(join(root, SKILL_DIR), { recursive: true, force: true });
  const hook = join(root, HOOK_PATH);
  await rm(hook, { force: true });
  // Remove the folders we made only if nothing else lives in them.
  await rmdir(join(root, '.claude', 'hooks')).catch(() => {});
  await rmdir(join(root, '.claude', 'skills')).catch(() => {});
  return { settings: settingsPath, skill: join(root, SKILL_DIR, 'SKILL.md'), hook };
}
