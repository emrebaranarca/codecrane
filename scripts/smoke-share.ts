import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function dimensions(width: number, height: number): void {
  assert(width >= 16 && height >= 16 && width * height <= 16_000_000, `Invalid dimensions ${width} × ${height}`);
}

function checkGif(bytes: Buffer): void {
  assert.match(bytes.toString('ascii', 0, 6), /^GIF8[79]a$/);
  const width = bytes.readUInt16LE(6);
  const height = bytes.readUInt16LE(8);
  dimensions(width, height);
  const tableSize = (flags: number) => flags & 0x80 ? 3 * (2 << (flags & 7)) : 0;
  let offset = 13 + tableSize(bytes[10]);
  let frames = 0;
  while (offset < bytes.length && bytes[offset] !== 0x3b) {
    const type = bytes[offset++];
    if (type === 0x21) {
      offset++; // Extension label.
    } else {
      assert.equal(type, 0x2c);
      const frameWidth = bytes.readUInt16LE(offset + 4);
      const frameHeight = bytes.readUInt16LE(offset + 6);
      assert(frameWidth > 0 && bytes.readUInt16LE(offset) + frameWidth <= width);
      assert(frameHeight > 0 && bytes.readUInt16LE(offset + 2) + frameHeight <= height);
      offset += 9 + tableSize(bytes[offset + 8]);
      assert(bytes[offset] >= 2 && bytes[offset] <= 8);
      offset++; // LZW minimum code size.
      frames++;
    }
    // Both extensions and image data end in a zero-length sub-block.
    while (offset < bytes.length && bytes[offset] !== 0) offset += 1 + bytes[offset];
    assert.equal(bytes[offset++], 0);
  }
  assert(frames > 1, 'Expected an animated GIF');
  assert.equal(bytes[offset], 0x3b);
  assert.equal(offset, bytes.length - 1);
}

const started = performance.now();
const cwd = mkdtempSync(join(tmpdir(), 'codecrane-share-'));
const run = (command: string, args: string[]) => execFileSync(command, args, { cwd, windowsHide: true, timeout: 15000 });
const cli = fileURLToPath(new URL('../lib/cli.js', import.meta.url));
try {
  run('git', ['init', '-q']);
  for (const lines of [20, 200, 400]) {
    writeFileSync(join(cwd, 'source.ts'), '// CodeCrane smoke test\n'.repeat(lines));
    run('git', ['add', 'source.ts']);
    run('git', ['-c', 'user.name=CodeCrane', '-c', 'user.email=smoke@example.test',
      '-c', 'commit.gpgsign=false', 'commit', '-qm', `${lines} lines`]);
  }
  const pngPath = join(cwd, 'snapshot with spaces.png');
  const gifPath = join(cwd, 'time.gif');
  run(process.execPath, [cli, 'snapshot', '.', '--out', pngPath]);
  run(process.execPath, [cli, 'timelapse', '.', '--out', gifPath, '--seconds', '4']);
  const png = readFileSync(pngPath);
  assert.deepEqual(png.subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
  assert.equal(png.readUInt32BE(8), 13);
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  dimensions(png.readUInt32BE(16), png.readUInt32BE(20));
  checkGif(readFileSync(gifPath));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
console.log(`Snapshot and timelapse smoke passed in ${((performance.now() - started) / 1000).toFixed(2)} s`);
