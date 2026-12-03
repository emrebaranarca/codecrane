// Reads a project folder into the metrics the renderer draws.

import { execFile } from 'node:child_process';
import { open, readFile, stat } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { strHash } from '../engine/hash.ts';
import type { ProjectMetrics } from '../site/model.ts';
import { listFiles } from './files.ts';
import { changedLines, fingerprintLines } from './lines.ts';
import { type FileStat, groupModules } from './modules.ts';

/** Larger files are almost always data or generated output. */
export const MAX_FILE_BYTES = 512 * 1024;
/** Files read at once. */
const PARALLEL = 24;
const MAX_GIT_PATHS = 128;
const STASH_ENTRIES = 8;

/** Trimmed output from a git command run in `root`, or null if it fails. */
function git(root: string, args: string[], input?: string): Promise<string | null> {
  return new Promise((resolve) => {
    const child = execFile('git', ['-C', root, ...args], {
      windowsHide: true, timeout: 1500,
      env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' },
    }, (err, stdout) => {
      const line = err ? '' : stdout.trim();
      resolve(line === '' ? null : line);
    });
    child.stdin?.on('error', () => {}); // The command can exit before reading all its input.
    child.stdin?.end(input);
  });
}

/** Read only the tail of the shared stash reflog, newest entries last. */
async function recentStashes(common: string): Promise<string[]> {
  try {
    const log = await open(join(common, 'logs', 'refs', 'stash'));
    try {
      const { size } = await log.stat();
      const tail = Buffer.alloc(Math.min(size, 16 * 1024));
      const { bytesRead } = await log.read(tail, 0, tail.length, size - tail.length);
      const lines = tail.toString('utf8', 0, bytesRead).split('\n');
      if (size > tail.length) lines.shift(); // The first record may be partial.
      return lines.flatMap((line) => {
        const id = /^[0-9a-f]+ ([0-9a-f]{40}|[0-9a-f]{64}) /.exec(line)?.[1];
        return id ? [id] : [];
      }).slice(-STASH_ENTRIES);
    } finally {
      await log.close();
    }
  } catch {
    return [];
  }
}

/** Match current contents against Git's index, HEAD and recent stash trees. */
async function gitCopies(root: string, common: string, paths: string[]): Promise<Set<string>> {
  // Both Git batch commands take one path per line.
  const candidates = /[\r\n]/.test(root) ? [] : paths.filter((path) => !/[\r\n]/.test(path));
  const matches = new Set<string>();
  if (candidates.length === 0) return matches;
  const recent = await recentStashes(common);
  const stashes = recent.length ? recent : ['refs/stash'];
  const sources = ['', 'HEAD', ...stashes, ...stashes.map((stash) => `${stash}^3`)];
  const [worktree, objects] = await Promise.all([
    git(root, ['hash-object', '--stdin-paths'], candidates.map((path) => join(root, path).split(sep).join('/')).join('\n') + '\n'),
    git(root, ['cat-file', '--batch-check=%(objectname) %(objecttype)'],
      candidates.flatMap((path) => sources.map((source) => `${source}:./${path}`)).join('\n') + '\n'),
  ]);
  if (!worktree || !objects) return matches;
  const hashes = worktree.split(/\r?\n/);
  const replies = objects.split(/\r?\n/);
  if (hashes.length !== candidates.length || replies.length !== candidates.length * sources.length) return matches;
  for (const [i, path] of candidates.entries()) {
    const start = i * sources.length;
    if (replies.slice(start, start + sources.length).includes(`${hashes[i]} blob`)) matches.add(path);
  }
  return matches;
}

/**
 * What makes this project itself, as text. Inside a git repository it is the
 * repository's first commit plus the folder's place in it, so every clone of
 * a project gets the same building whatever its folder is called. Elsewhere
 * it is the folder's name.
 */
export async function projectIdentity(root: string): Promise<string> {
  const first = await git(root, ['rev-list', '--max-parents=0', 'HEAD']);
  if (first === null) return basename(root);
  const within = (await git(root, ['rev-parse', '--show-prefix'])) ?? '';
  return `${first.split('\n', 1)[0].trim()}:${within}`;
}

export interface Snapshot {
  /** Folder name of the project. */
  name: string;
  /** The project's fingerprint: the number its building's look is drawn from. */
  seed: number;
  files: number;
  loc: number;
  metrics: ProjectMetrics;
}

interface Cached {
  mtimeMs: number;
  size: number;
  hashes: Float64Array;
}

/**
 * Scans one project folder. Keep the instance around: it remembers each
 * file's line fingerprints by modification time, so a rescan after an edit only
 * rereads what changed.
 */
export class Scanner {
  readonly root: string;
  private cache = new Map<string, Cached>();
  private open = new Set<string>();
  private pending: Promise<unknown> = Promise.resolve();
  private sessionLines = 0;
  private seed: number | null = null;
  private readonly gitDirs: Promise<string | null>;
  private lastGitState: string | null = null;

  constructor(root: string) {
    this.root = resolve(root);
    this.gitDirs = git(this.root, ['rev-parse', '--path-format=absolute', '--absolute-git-dir', '--git-common-dir']);
  }

  scan(): Promise<Snapshot> {
    const result = this.pending.then(() => this.read());
    this.pending = result.catch(() => {});
    return result;
  }

  private async read(): Promise<Snapshot> {
    const gitState = this.readGitState();
    // An unmerged Git index can list the same path at multiple stages.
    const paths = [...new Set(await listFiles(this.root))];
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

    const state = await gitState;
    const name = basename(this.root);
    // Worked out once: a project does not change who it is while we watch it.
    if (this.seed === null) {
      this.seed = strHash(await projectIdentity(this.root));
    } else if (state === this.lastGitState) {
      const edits = new Map<string, number>();
      let removedFiles = 0;
      let removedLines = 0;
      for (const [path, file] of next) {
        const previous = this.cache.get(path);
        if (file === previous) continue;
        const lines = previous ? changedLines(previous.hashes, file.hashes) : file.hashes.length;
        if (lines) edits.set(path, lines);
      }
      for (const [path, file] of this.cache) {
        if (!next.has(path) && file.hashes.length) {
          removedFiles++;
          removedLines += file.hashes.length;
        }
      }
      const common = (await this.gitDirs)?.split(/\r?\n/)[1];
      if (!common || state === null || edits.size + removedFiles <= MAX_GIT_PATHS) {
        const copies = common && state !== null && edits.size
          ? await gitCopies(this.root, common, [...edits.keys()]) : new Set<string>();
        for (const [path, lines] of edits) {
          if (!copies.has(path)) this.sessionLines += lines;
        }
        this.sessionLines += removedLines;
      }
    }
    this.lastGitState = state;
    this.cache = next;
    stats.sort((a, b) => (a.path < b.path ? -1 : 1));
    return {
      name,
      seed: this.seed,
      files: stats.length,
      loc: stats.reduce((n, f) => n + f.loc, 0),
      metrics: { modules: groupModules(stats, name, this.open), failingTests: 0, sessionLines: this.sessionLines },
    };
  }

  /** Git resolves the commit even for packed refs and linked worktrees. */
  private async readGitState(): Promise<string | null> {
    const dirs = await this.gitDirs;
    if (dirs === null) return null;
    const [local, common] = dirs.split(/\r?\n/);
    const head = await readFile(join(local, 'HEAD'), 'utf8').catch(() => null);
    if (head === null) return null;
    const marker = async (path: string): Promise<string | null> => {
      const info = await stat(path).catch(() => null);
      return info && `${info.ino}:${info.size}:${info.mtimeMs}`;
    };
    // A changed marker suppresses the whole interval. A normal commit also
    // advances HEAD, but the running total from earlier scans is kept.
    return JSON.stringify(await Promise.all([
      head.trim(),
      git(this.root, ['rev-parse', '--verify', 'HEAD']),
      ...['logs/HEAD', 'ORIG_HEAD', 'MERGE_HEAD', 'rebase-merge', 'rebase-apply'].map((path) => marker(join(local, path))),
      ...['refs/stash', 'logs/refs/stash'].map((path) => marker(join(common, path))),
    ]));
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
        return hit.hashes.length;
      }
      const contents = await readFile(full);
      if (contents.length > MAX_FILE_BYTES) return 0;
      const hashes = fingerprintLines(contents);
      next.set(path, { mtimeMs: s.mtimeMs, size: s.size, hashes });
      return hashes.length;
    } catch {
      // Deleted between listing and reading, or unreadable.
      return 0;
    }
  }
}
