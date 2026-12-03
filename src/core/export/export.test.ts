import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import { inflateSync } from 'node:zlib';
import { Scanner } from '../scan.ts';
import { Gif, palette } from './gif.ts';
import { readHistory } from './history.ts';

const exec = promisify(execFile);
const packageDir = fileURLToPath(new URL('../../../', import.meta.url));
let scratch: string;
let root: string;
let cli: string;

const git = (args: string[]) => exec('git', ['-C', root, ...args], { windowsHide: true });
const run = (...args: string[]) => exec(process.execPath, [cli, ...args], { cwd: scratch });

before(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'codecrane export '));
  root = join(scratch, 'repo with spaces');
  await mkdir(root);
  const build = join(scratch, 'lib');
  // Build the real CLI without opening a Vite server. The temp tree is outside this package.
  await writeFile(join(scratch, 'package.json'), '{"type":"module"}');
  await exec(process.execPath, [
    join(packageDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '-c', 'vite.cli.config.ts', '--outDir', build,
  ], { cwd: packageDir });
  cli = join(build, 'cli.js');
  await git(['init']);
  await git(['config', 'user.name', 'CodeCrane Test']);
  await git(['config', 'user.email', 'codecrane@example.test']);
  await git(['config', 'commit.gpgsign', 'false']);
  await mkdir(join(root, 'source files'));
  await mkdir(join(root, 'vendor'));
  await mkdir(join(root, 'main', 'engine'), { recursive: true });
  await mkdir(join(root, 'main', 'ui'), { recursive: true });
  await mkdir(join(root, 'retired'));
  await writeFile(join(root, 'main', 'engine', 'main.ts'), 'engine\n'.repeat(30));
  await writeFile(join(root, 'retired', 'retired.ts'), 'retired\n'.repeat(120));
  await mkdir(join(root, '.codecrane'));
  await writeFile(join(root, 'source files', 'one.ts'), 'export const x = 1;\r\n  \r\n');
  await writeFile(join(root, 'source files', 'duplicate.ts'), 'export const x = 1;\r\n  \r\n');
  await writeFile(join(root, 'source files', 'empty.ts'), ' \r\n\t');
  await writeFile(join(root, 'big.ts'), 'x'.repeat(512 * 1024 + 1));
  await writeFile(join(root, 'binary.ts'), Buffer.from([120, 0, 10]));
  await writeFile(join(root, 'api.generated.ts'), 'ignored\n');
  await writeFile(join(root, 'vendor', 'ignored.js'), 'ignored\n');
  await writeFile(join(root, '.gitignore'), 'source files/\n');
  await writeFile(join(root, '.codecrane', 'blueprint.json'), '{"archetype":"factory","reason":"Processes orders."}');
  await writeFile(join(root, '.codecrane', 'status.json'), '{"failingTests":2}');
  await git(['add', '-f', '.']);
  await git(['commit', '-m', 'first']);
  await rm(join(root, 'retired'), { recursive: true });
  await writeFile(join(root, 'main', 'ui', 'ui.ts'), 'ui\n'.repeat(14));
  await writeFile(join(root, 'source files', 'added.ts'), 'first\n\nsecond');
  await git(['add', '-f', '.']);
  await git(['commit', '-m', 'second']);
});

after(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

test('snapshot PNG is deterministic, sized at the requested whole pixel scale, and includes the blueprint reason', async () => {
  const a = join(scratch, 'first snapshot.png');
  const b = join(scratch, 'second snapshot.png');
  const c = join(scratch, 'double.png');
  await run('snapshot', root, '--out', a, '--scale', '1', '--background', 'transparent');
  await run('snapshot', root, '--out', b, '--scale', '1', '--background', 'transparent', '--finished');
  await run('snapshot', root, '--out', c, '--scale', '2', '--background', 'transparent');
  const [first, second, double] = await Promise.all([a, b, c].map((file) => readFile(file)));
  assert.deepEqual(first.subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
  assert.equal(first.toString('ascii', 12, 16), 'IHDR');
  assert.equal(first[25], 6);
  assert(first.includes(Buffer.from('Processes orders.')));
  assert.deepEqual(first, second);
  for (const offset of [16, 20]) {
    assert(first.readUInt32BE(offset) > 0);
    assert.equal(double.readUInt32BE(offset), first.readUInt32BE(offset) * 2);
  }
});

test('history matches a clean HEAD scan, honors subfolder paths, and caches blobs', async () => {
  const before = await git(['status', '--porcelain']);
  const history = await readHistory(root);
  const head = await new Scanner(root).scan();
  const last = history.frames.at(-1)!;
  assert.equal(last.loc, 48);
  assert.equal(last.files, 5);
  assert(history.frames[0].metrics.modules.some(({ name }) => name === 'main/engine'));
  assert(!history.frames[0].metrics.modules.some(({ name }) => name === 'main' || name === 'retired'));
  assert.equal(last.loc, head.loc);
  assert.equal(last.files, head.files);
  assert.deepEqual(last.metrics.modules, head.metrics.modules);
  assert.equal(history.blobReads, 7);
  assert(history.cacheHits >= 5);
  const subfolder = join(root, 'source files');
  assert.deepEqual((await readHistory(subfolder)).frames.at(-1)?.metrics.modules, (await new Scanner(subfolder).scan()).metrics.modules);
  assert.deepEqual(await git(['status', '--porcelain']), before);
});

function inspectGif(bytes: Buffer) {
  assert.equal(bytes.toString('ascii', 0, 6), 'GIF89a');
  const width = bytes.readUInt16LE(6);
  const height = bytes.readUInt16LE(8);
  let i = 13 + 3 * (2 << (bytes[10] & 7));
  const skipBlocks = (): void => {
    while (i < bytes.length && bytes[i] !== 0) i += 1 + bytes[i];
    assert.equal(bytes[i++], 0);
  };
  let frames = 0;
  let duration = 0;
  while (bytes[i] !== 0x3b && i < bytes.length) {
    const marker = bytes[i++];
    if (marker === 0x21) {
      if (bytes[i++] === 0xf9) duration += bytes.readUInt16LE(i + 2);
      skipBlocks();
    } else {
      assert.equal(marker, 0x2c);
      assert(bytes.readUInt16LE(i) + bytes.readUInt16LE(i + 4) <= width);
      assert(bytes.readUInt16LE(i + 2) + bytes.readUInt16LE(i + 6) <= height);
      assert.equal(bytes[i + 8] & 0x80, 0);
      assert(bytes[i + 9] >= 2 && bytes[i + 9] <= 8);
      frames++;
      i += 10;
      skipBlocks();
    }
  }
  assert.equal(i, bytes.length - 1);
  return { width, height, frames, duration };
}

test('timelapse writes a GIF with the expected frame count and duration', async () => {
  const out = join(scratch, 'history with spaces.gif');
  await run('timelapse', root, '--out', out, '--seconds', '2', '--fps', '6', '--scale', '1');
  const gif = inspectGif(await readFile(out));
  assert(gif.width > 0 && gif.height > 0);
  assert.equal(gif.frames, 12);
  assert.equal(gif.duration, 200);
});

test('timelapse rejects non-Git folders cleanly', async () => {
  await assert.rejects(run('timelapse', scratch), { code: 1, stderr: /needs a Git working tree/ });
});

/** Test decoder for the encoder's global-table, noninterlaced, keep-previous frames. */
function decodeGif(bytes: Buffer, onFrame?: (rgb: Buffer) => void) {
  const { width, height } = inspectGif(bytes);
  const tableEnd = 13 + 3 * (2 << (bytes[10] & 7));
  const table = bytes.subarray(13, tableEnd);
  const rgb = Buffer.alloc(width * height * 3);
  let first: Buffer | undefined;
  let cursor = tableEnd;
  const blocks = (): Buffer => {
    const chunks: Buffer[] = [];
    for (let length = bytes[cursor++]; length > 0; length = bytes[cursor++]) {
      chunks.push(bytes.subarray(cursor, cursor + length));
      cursor += length;
    }
    return Buffer.concat(chunks);
  };
  while (bytes[cursor] !== 0x3b) {
    const kind = bytes[cursor++];
    if (kind === 0x21) {
      const extension = bytes[cursor++];
      if (extension === 0xf9) assert.equal(bytes[cursor + 1], 5);
      blocks();
      continue;
    }
    assert.equal(kind, 0x2c);
    const x = bytes.readUInt16LE(cursor);
    const y = bytes.readUInt16LE(cursor + 2);
    const w = bytes.readUInt16LE(cursor + 4);
    const h = bytes.readUInt16LE(cursor + 6);
    cursor += 9;
    const minimum = bytes[cursor++];
    const data = blocks();
    const clear = 1 << minimum;
    const end = clear + 1;
    const codes = Array.from({ length: clear }, (_, i) => [i]);
    let size = minimum + 1;
    let bit = 0;
    let previous: number[] | undefined;
    let pixel = 0;
    for (;;) {
      assert(bit + size <= data.length * 8);
      let code = 0;
      for (let b = 0; b < size; b++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << b;
      if (code === clear) {
        codes.length = end + 1;
        previous = undefined;
        size = minimum + 1;
        continue;
      }
      if (code === end) break;
      const entry = codes[code] ?? (code === codes.length && previous ? [...previous, previous[0]] : undefined);
      assert(entry);
      for (const index of entry) {
        const offset = ((y + Math.floor(pixel / w)) * width + x + pixel % w) * 3;
        if (index) table.copy(rgb, offset, index * 3, index * 3 + 3);
        pixel++;
      }
      if (previous && codes.length < 4096) {
        codes.push([...previous, entry[0]]);
        if (codes.length === 1 << size && size < 12) size++;
      }
      previous = entry;
    }
    assert.equal(pixel, w * h);
    first ??= Buffer.from(rgb);
    onFrame?.(rgb);
  }
  return { width, height, first: first!, rgb };
}

function decodePng(bytes: Buffer) {
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const idat: Buffer[] = [];
  for (let i = 8; i < bytes.length;) {
    const size = bytes.readUInt32BE(i);
    if (bytes.toString('ascii', i + 4, i + 8) === 'IDAT') idat.push(bytes.subarray(i + 8, i + 8 + size));
    i += 12 + size;
  }
  const rows = inflateSync(Buffer.concat(idat));
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    const start = y * (width * 4 + 1);
    assert.equal(rows[start], 0);
    for (let x = 0; x < width; x++) {
      rows.copy(rgb, (y * width + x) * 3, start + 1 + x * 4, start + 4 + x * 4);
    }
  }
  return { width, height, rgb };
}

function cropArt({ width, height, rgb }: { width: number; height: number; rgb: Buffer }) {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgb.readUIntBE((y * width + x) * 3, 3) === 0xbfd9e8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const rows = [];
  for (let y = top; y <= bottom; y++) rows.push(rgb.subarray((y * width + left) * 3, (y * width + right + 1) * 3));
  return { width: right - left + 1, height: bottom - top + 1, pixels: Buffer.concat(rows) };
}

test('timelapse opens on bare ground and its last decoded building matches the HEAD snapshot pixel for pixel', async () => {
  const pngOut = join(scratch, 'head.png');
  const gifOut = join(scratch, 'head.gif');
  await run('snapshot', root, '--out', pngOut, '--scale', '1', '--no-caption');
  await run('timelapse', root, '--out', gifOut, '--scale', '1', '--seconds', '4');
  const snapshot = decodePng(await readFile(pngOut));
  const { first, ...last } = decodeGif(await readFile(gifOut));
  // Strip the caption band and find the occupied rectangle in each composition.
  last.height -= 21;
  const opening = cropArt({ ...last, rgb: first });
  const finish = cropArt(last);
  assert(opening.height < finish.height);
  assert.deepEqual(finish, cropArt(snapshot));
});


test('an overfull animation keeps popular colors exact and decodes entirely within its global palette', () => {
  const width = 100;
  const height = 70;
  const dominant = [0x6321ef, 0x128b6b, 0x0909d9];
  let seed = 123;
  const source = dominant.map((color) => Uint32Array.from({ length: width * height }, (_, i) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return i < 1000 ? color : (seed >>> 16) % 700;
  }));
  const histogram = new Map<number, number>();
  for (const frame of source) {
    for (const color of frame) histogram.set(color, (histogram.get(color) ?? 0) + 1);
  }
  assert(histogram.size > 600);
  const { indices, table, reduced } = palette(histogram);
  assert(reduced);
  assert.equal(new Set(table.slice(1)).size, 255);
  const gif = new Gif(width, height, 1, table, false);
  for (const frame of source) gif.add(Uint8Array.from(frame, (color) => indices.get(color)!), 8);
  const bytes = gif.finish();
  const encodedColors = new Set(Array.from({ length: 255 }, (_, i) => bytes.readUIntLE(16 + i * 3, 3)));
  assert.equal(encodedColors.size, 255);
  assert.deepEqual(inspectGif(bytes), { width, height, frames: 3, duration: 24 });
  let frame = 0;
  decodeGif(bytes, (rgb) => {
    for (let i = 0; i < width * height; i++) {
      const pixel = rgb.readUIntLE(i * 3, 3);
      assert(encodedColors.has(pixel));
      if (i < 1000) assert.equal(pixel, dominant[frame]);
      assert.equal(pixel, table[indices.get(source[frame][i])!]);
    }
    frame++;
  });
  assert.equal(frame, source.length);
});

test('an animation below the palette limit retains the original encoded bytes', () => {
  const colors = [0x0f2747, 0xa6ef44, 0x030201, 0xffffff];
  const { indices, table, reduced } = palette(new Map(colors.map((color) => [color, 1])), new Set([colors[2], colors[0]]));
  assert.equal(reduced, false);
  const gif = new Gif(80, 40, 2, table, false);
  let seed = 123;
  for (let frame = 0; frame < 3; frame++) {
    gif.add(Uint8Array.from({ length: 3200 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return indices.get(colors[seed >>> 30])!;
    }), 8);
  }
  assert.equal(createHash('sha256').update(gif.finish()).digest('hex'),
    '77e87ec34517d1c21c033a8c39f95d70b6e37dbdf824205f232bab6e1795bf51');
});
