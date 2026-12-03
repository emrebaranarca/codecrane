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
  commitIndex: number;
}

/** One pipe for all cache misses. Read each binary reply by its advertised byte length. */
class Blobs {
  private child;
  private chunks;
  private pending = Buffer.alloc(0);
  private body = Buffer.allocUnsafe(MAX_FILE_BYTES);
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

  async load(missing: Map<string, number>): Promise<void> {
    if (!missing.size) return;
    // Queue requests before reading so one pipe chunk can carry multiple replies.
    this.child.stdin.write([...missing.keys()].join('\n') + '\n');
    for (const [id, size] of missing) {
      let newline = this.pending.indexOf(10);
      while (newline < 0) {
        await this.fill();
        newline = this.pending.indexOf(10);
      }
      const header = this.pending.toString('ascii', 0, newline);
      if (header !== `${id} blob ${size}`) {
        throw new Error(`Git could not read blob ${id}.`);
      }
      this.pending = this.pending.subarray(newline + 1);
      // Keep the common one-chunk reply zero-copy. Large blobs are copied at most once.
      let body = this.pending.subarray(0, size);
      if (body.length < size) {
        const initial = body;
        body = this.body.subarray(0, size);
        initial.copy(body);
        let written = initial.length;
        this.pending = this.pending.subarray(written);
        while (written < size) {
          if (this.pending.length === 0) await this.fill();
          const take = Math.min(this.pending.length, size - written);
          this.pending.copy(body, written, 0, take);
          written += take;
          this.pending = this.pending.subarray(take);
        }
      } else {
        this.pending = this.pending.subarray(size);
      }
      if (this.pending.length === 0) await this.fill();
      this.pending = this.pending.subarray(1);
      const loc = countLines(body);
      // The requested id can be a slice into an entire ls-tree result.
      this.counts.set(header.slice(0, id.length), loc);
      this.reads++;
    }
  }

  async close(): Promise<void> {
    this.child.stdin.end();
    this.child.stdout.destroy();
    await this.done;
  }
}

/** Choose milestones from measured growth, with a commit-order floor for quiet history. */
export function growthKeys(probes: Keyframe[], limit: number): Keyframe[] {
  if (probes.length <= limit) return probes;
  const last = probes.length - 1;
  const commits = probes[last].commitIndex;
  const floor = Math.max(1, probes[last].loc) / 4;
  const distance = [0];
  for (let i = 1; i <= last; i++) {
    distance.push(distance[i - 1] + Math.abs(probes[i].loc - probes[i - 1].loc)
      + floor * (probes[i].commitIndex - probes[i - 1].commitIndex) / commits);
  }
  const selected = new Set([0, last]);
  if (limit > 2 && !probes[0].loc) {
    const rise = probes.findIndex((probe) => probe.metrics.modules.length > 0);
    if (rise > 0 && rise < last && distance[rise] < distance[last] / (limit - 1)) selected.add(rise);
  }
  const intervals = limit - selected.size + 1;
  for (let i = 1, at = 1; i < intervals; i++) {
    const target = distance[last] * i / intervals;
    while (at < last && target > (distance[at] + distance[at + 1]) / 2) at++;
    selected.add(at);
  }
  return probes.filter((_, i) => selected.has(i));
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

  // Bound the work on long histories. Extra early probes resolve the startup years.
  const last = commits.length - 1;
  const intervals = Math.min(last, Math.ceil(1.5 * (maxKeys - 1)));
  const candidates = new Set(Array.from({ length: intervals + 1 }, (_, i) => Math.round(i * last / intervals)));
  for (const divisor of [2, 4, 8, 16]) candidates.add(Math.round(last / intervals / divisor));
  const indices = [...candidates].sort((a, b) => a - b);
  const count = indices.length;
  const name = basename(root);
  const frames: Keyframe[] = [];
  const blobs = new Blobs(root);
  const open = new Set<string>();
  let countedFiles = 0;
  try {
    // Determine the layout from HEAD before walking the earlier samples.
    const headNames = new Map<string, string>();
    for (let read = 0; read < count; read++) {
      const i = read === 0 ? count - 1 : read - 1;
      const commitIndex = indices[i];
      const [commit, date] = commits[commitIndex].split(' ');
      const tree = await git(root, [
        'ls-tree', '-r', '-l', '-z', '--full-tree', commit, '--', ...(prefix ? [`:(literal)${prefix}`] : []),
      ]);
      const files: { path: string; id: string }[] = [];
      const missing = new Map<string, number>();
      let start = 0;
      while (start < tree.length) {
        const end = tree.indexOf('\0', start);
        const entry = start;
        start = end + 1;
        if (!tree.startsWith('100', entry)) continue; // Regular files only.
        const tab = tree.indexOf('\t', entry);
        const path = tree.slice(tab + 1 + prefix.length, end);
        if (!isCounted(path)) continue;
        // Regular-file records start with "100644 blob " or "100755 blob ".
        const oidStart = entry + 12;
        const size = Number(tree.slice(oidStart + commit.length, tab));
        if (size > MAX_FILE_BYTES) continue;
        const id = tree.slice(oidStart, oidStart + commit.length);
        files.push({ path, id });
        if (!blobs.counts.has(id)) missing.set(id, size);
      }
      countedFiles += files.length;
      await blobs.load(missing);
      const stats: FileStat[] = [];
      for (const { path, id } of files) {
        const loc = blobs.counts.get(id)!;
        if (loc > 0) stats.push({ path, loc });
      }
      stats.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
      const isHead = read === 0;
      const modules = groupModules(stats, name, open, !isHead);
      if (isHead) {
        for (const module of modules) {
          // Detach the names from the tree output and reuse them in every probe.
          const name = Buffer.from(module.name, 'utf16le').toString('utf16le');
          headNames.set(name, name);
        }
      }
      const visible = [];
      for (const module of modules) {
        const name = headNames.get(module.name);
        if (name !== undefined) visible.push({ ...module, name });
      }
      frames[i] = {
        date, commitIndex, files: stats.length, loc: stats.reduce((sum, file) => sum + file.loc, 0),
        metrics: { modules: visible, failingTests: 0 },
      };
      if (read === 0 || (read + 1) % 10 === 0 || read + 1 === count) progress(`Read history ${read + 1}/${count}`);
    }
  } finally {
    await blobs.close();
  }
  return { frames: growthKeys(frames, maxKeys), probes: frames, commits: commits.length, blobReads: blobs.reads, cacheHits: countedFiles - blobs.reads };
}
