// Reads a project folder into the metrics the renderer draws.

import { readFile, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import type { ProjectMetrics } from '../site/model.ts';
import { listFiles } from './files.ts';
import { countLines } from './lines.ts';
import { type FileStat, groupModules } from './modules.ts';

/** Larger files are almost always data or generated output. */
const MAX_FILE_BYTES = 512 * 1024;
/** Files read at once. */
const PARALLEL = 24;

export interface Snapshot {
  /** Folder name of the project. */
  name: string;
  files: number;
  loc: number;
  metrics: ProjectMetrics;
}

interface Cached {
  mtimeMs: number;
  size: number;
  loc: number;
}

/**
 * Scans one project folder. Keep the instance around: it remembers each
 * file's line count by modification time, so a rescan after an edit only
 * rereads what changed.
 */
export class Scanner {
  readonly root: string;
  private cache = new Map<string, Cached>();
  private open = new Set<string>();

  constructor(root: string) {
    this.root = resolve(root);
  }

  async scan(): Promise<Snapshot> {
    const paths = await listFiles(this.root);
    const next = new Map<string, Cached>();
    const stats: FileStat[] = [];

    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < paths.length) {
        const path = paths[cursor++];
        const loc = await this.measure(path, next);
        if (loc > 0) stats.push({ path, loc });
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    this.cache = next;

    const name = basename(this.root);
    stats.sort((a, b) => (a.path < b.path ? -1 : 1));
    return {
      name,
      files: stats.length,
      loc: stats.reduce((n, f) => n + f.loc, 0),
      metrics: { modules: groupModules(stats, name, this.open), failingTests: 0 },
    };
  }

  /** Line count of one file, or 0 if it is missing, too large, or binary. */
  private async measure(path: string, next: Map<string, Cached>): Promise<number> {
    const full = join(this.root, path);
    try {
      const s = await stat(full);
      if (!s.isFile() || s.size > MAX_FILE_BYTES) return 0;
      const hit = this.cache.get(path);
      if (hit !== undefined && hit.mtimeMs === s.mtimeMs && hit.size === s.size) {
        next.set(path, hit);
        return hit.loc;
      }
      const loc = Math.max(0, countLines(await readFile(full)));
      next.set(path, { mtimeMs: s.mtimeMs, size: s.size, loc });
      return loc;
    } catch {
      // Deleted between listing and reading, or unreadable.
      return 0;
    }
  }
}
