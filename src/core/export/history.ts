import { execFile, spawn } from 'node:child_process';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import { isCounted } from '../files.ts';
import { countLines } from '../lines.ts';
import { groupModules, type FileStat } from '../modules.ts';
import { MAX_FILE_BYTES, type Snapshot } from '../scan.ts';

const exec = promisify(execFile);
const env = { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' };

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await exec('git', ['-C', root, ...args], {
    env, windowsHide: true, maxBuffer: 128 * 1024 * 1024,
  });
  return stdout;
}

export interface Keyframe extends Omit<Snapshot, 'seed' | 'name'> {
  date: string;
}

/** One pipe for all cache misses. Read each binary reply by its advertised byte length. */
class Blobs {
  private child;
  private chunks;
  private pending = Buffer.alloc(0);
  private done;
  private failure: Error | undefined;
  readonly counts = new Map<string, number>();
  reads = 0;

  constructor(root: string) {
    this.child = spawn('git', ['-C', root, 'cat-file', '--batch'], {
      env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.child.on('error', (err) => { this.failure = err; });
    this.child.stdin.on('error', (err) => { this.failure = err; });
    this.done = new Promise<void>((resolve) => this.child.on('close', () => resolve()));
    this.chunks = this.child.stdout[Symbol.asyncIterator]();
  }

  private async fill(): Promise<void> {
    const next = await this.chunks.next();
    if (next.done) throw this.failure ?? new Error('Git stopped reading historical blobs.');
    this.pending = this.pending.length ? Buffer.concat([this.pending, next.value]) : next.value;
  }

  async count(id: string, size: number): Promise<number> {
    const hit = this.counts.get(id);
    if (hit !== undefined) return hit;
    this.child.stdin.write(id + '\n');
    let newline = this.pending.indexOf(10);
    while (newline < 0) {
      await this.fill();
      newline = this.pending.indexOf(10);
    }
    if (this.pending.toString('ascii', 0, newline) !== `${id} blob ${size}`) {
      throw new Error(`Git could not read blob ${id}.`);
    }
    this.pending = this.pending.subarray(newline + 1);
    while (this.pending.length <= size) await this.fill();
    const loc = countLines(this.pending.subarray(0, size));
    this.pending = this.pending.subarray(size + 1);
    this.counts.set(id, loc);
    this.reads++;
    return loc;
  }

  async close(): Promise<void> {
    this.child.stdin.end();
    await this.done;
  }
}

export async function readHistory(root: string, progress: (message: string) => void = () => {}, maxKeys = 60) {
  let prefix: string;
  try {
    prefix = (await git(root, ['rev-parse', '--show-prefix'])).replace(/\r?\n$/, '');
  } catch {
    throw new Error('Timelapse needs a Git working tree and Git installed.');
  }
  const log = await git(root, ['log', '--first-parent', '--reverse', '--format=%H %cs', 'HEAD'])
    .catch(() => { throw new Error('Timelapse needs at least two commits on the current branch.'); });
  const commits = log.trim().split(/\r?\n/);
  if (commits.length < 2) throw new Error('Timelapse needs at least two commits on the current branch.');

  // Equal intervals in commit order keep bursts visible even when dates are identical.
  const count = Math.min(commits.length, maxKeys);
  const name = basename(root);
  const frames: Keyframe[] = [];
  const blobs = new Blobs(root);
  const open = new Set<string>();
  let cacheHits = 0;
  try {
    // Determine the layout from HEAD before walking the earlier samples.
    let headNames = new Set<string>();
    for (let read = 0; read < count; read++) {
      const i = read === 0 ? count - 1 : read - 1;
      const [commit, date] = commits[Math.round(i * (commits.length - 1) / (count - 1))].split(' ');
      const tree = await git(root, [
        'ls-tree', '-r', '-l', '-z', '--full-tree', commit, '--', ...(prefix ? [`:(literal)${prefix}`] : []),
      ]);
      const stats: FileStat[] = [];
      let start = 0;
      while (start < tree.length) {
        const end = tree.indexOf('\0', start);
        const tab = tree.indexOf('\t', start);
        const path = tree.slice(tab + 1 + prefix.length, end);
        const [mode, type, id, bytes] = tree.slice(start, tab).split(/ +/);
        start = end + 1;
        if (type !== 'blob' || !mode.startsWith('100') || Number(bytes) > MAX_FILE_BYTES || !isCounted(path)) continue;
        if (blobs.counts.has(id)) cacheHits++;
        const loc = await blobs.count(id, Number(bytes));
        if (loc > 0) stats.push({ path, loc });
      }
      stats.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
      const isHead = read === 0;
      const modules = groupModules(stats, name, open, !isHead);
      if (isHead) headNames = new Set(modules.map((module) => module.name));
      frames[i] = {
        date, files: stats.length, loc: stats.reduce((sum, file) => sum + file.loc, 0),
        metrics: { modules: modules.filter((module) => headNames.has(module.name)), failingTests: 0 },
      };
      if (read === 0 || (read + 1) % 10 === 0 || read + 1 === count) progress(`Read history ${read + 1}/${count}`);
    }
  } finally {
    await blobs.close();
  }
  return { frames, commits: commits.length, blobReads: blobs.reads, cacheHits };
}
