// Which kind of building a project gets.
//
// The agent decides by reading the project and writing
// `.codecrane/blueprint.json`. Until it has, a size-based guess stands in.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ArchetypeId } from '../site/archetype.ts';
import { type Style, cleanStyle } from '../site/catalog.ts';
import type { ProjectMetrics } from '../site/model.ts';
import { ensureStateDir } from './status.ts';

export const BLUEPRINT_PATH = '.codecrane/blueprint.json';

export const ARCHETYPE_IDS: readonly ArchetypeId[] = ['tower', 'cabin', 'factory', 'prefab'];

export interface Blueprint {
  archetype: ArchetypeId;
  /** Why the agent picked it. Shown to the user, not interpreted. */
  reason?: string;
  /**
   * The building's character, chosen by name: a wall palette, a roof and so on.
   * Whatever is left out is decided by the project's own fingerprint.
   */
  style?: Style;
}

/** Parse blueprint JSON. Returns null for anything that is not a valid blueprint. */
export function parseBlueprint(text: string): Blueprint | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { archetype, reason, style } = data as Record<string, unknown>;
  if (typeof archetype !== 'string' || !ARCHETYPE_IDS.includes(archetype as ArchetypeId)) return null;
  const out: Blueprint = { archetype: archetype as ArchetypeId };
  if (typeof reason === 'string') out.reason = reason;
  // A style is advice. Names we do not know are dropped, not treated as an error.
  const known = cleanStyle(out.archetype, style);
  if (Object.keys(known).length > 0) out.style = known;
  return out;
}

/** The project's blueprint, or null if it has none or it is malformed. */
export async function readBlueprint(root: string): Promise<Blueprint | null> {
  try {
    return parseBlueprint(await readFile(join(root, BLUEPRINT_PATH), 'utf8'));
  } catch {
    return null;
  }
}

/** Save the project's blueprint. */
export async function writeBlueprint(root: string, blueprint: Blueprint): Promise<void> {
  await ensureStateDir(root);
  await writeFile(join(root, BLUEPRINT_PATH), `${JSON.stringify(blueprint, null, 2)}\n`);
}

/** A stand-in choice by size alone: a few files get a prefab, a small project a lodge, the rest a tower. */
export function guessArchetype(m: ProjectMetrics): ArchetypeId {
  const loc = m.modules.reduce((n, x) => n + x.loc, 0);
  const files = m.modules.reduce((n, x) => n + x.files, 0);
  if (files <= 4 && loc < 400) return 'prefab';
  if (loc < 5000) return 'cabin';
  return 'tower';
}
