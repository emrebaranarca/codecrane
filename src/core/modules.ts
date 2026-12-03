// Turns a flat file list into the handful of modules that become buildings.

import type { ModuleMetrics } from '../site/model.ts';

export interface FileStat {
  /** Project-relative path with forward slashes. */
  path: string;
  loc: number;
}

/** A folder holding this share of its level's lines is opened into its subfolders. */
const OPEN_AT = 0.7;
/** An opened folder stays open until its share drops below this, so the layout does not flap. */
const CLOSE_BELOW = 0.5;
/** How many folders deep opening may go. */
const MAX_DEPTH = 3;

const sum = (files: FileStat[]): number => files.reduce((n, f) => n + f.loc, 0);

/**
 * Group files into modules. Top-level folders are modules, but a folder that
 * dominates (think `src/`) is replaced by its own subfolders, so a project
 * does not collapse into one giant building.
 *
 * `open` remembers which folders were opened last time. Pass the same set on
 * every call to keep module names stable as line counts drift. With a fixed
 * layout, only the folders already in that set can open.
 */
export function groupModules(
  files: FileStat[],
  rootName: string,
  open: Set<string> = new Set(),
  fixed = false,
): ModuleMetrics[] {
  const out: ModuleMetrics[] = [];
  const add = (name: string, list: FileStat[]): void => {
    const loc = sum(list);
    if (loc > 0) out.push({ name, files: list.length, loc });
  };

  const collect = (list: FileStat[], prefix: string, looseName: string, depth: number): void => {
    const loose: FileStat[] = [];
    const dirs = new Map<string, FileStat[]>();
    for (const f of list) {
      const cut = f.path.indexOf('/', prefix.length);
      if (cut < 0) {
        loose.push(f);
        continue;
      }
      const dir = f.path.slice(prefix.length, cut);
      const bucket = dirs.get(dir);
      if (bucket) bucket.push(f);
      else dirs.set(dir, [f]);
    }

    add(looseName, loose);
    const total = sum(list);
    for (const [dir, inside] of dirs) {
      const path = prefix + dir;
      const share = total > 0 ? sum(inside) / total : 0;
      const hasSubfolders = inside.some((f) => f.path.indexOf('/', path.length + 1) >= 0);
      const threshold = open.has(path) ? CLOSE_BELOW : OPEN_AT;
      if (fixed ? open.has(path) : depth < MAX_DEPTH && hasSubfolders && share >= threshold) {
        if (!fixed) open.add(path);
        collect(inside, `${path}/`, path, depth + 1);
      } else {
        if (!fixed) open.delete(path);
        add(path, inside);
      }
    }
  };

  collect(files, '', rootName, 0);
  return out.sort((a, b) => b.loc - a.loc || a.name.localeCompare(b.name));
}
