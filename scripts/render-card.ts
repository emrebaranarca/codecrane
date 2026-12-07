// Draws the picture shown when a link to the site is shared (1200 x 630):
// the mark, the headline in the snapshot letters, and a building on its site.
//
//   node scripts/render-card.ts
//
// Writes web/public/card.png.

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { glyphs } from '../src/core/export/font.ts';
import { COLORS, MARK } from './mark.ts';
import { png } from './png.ts';
import { loadSite } from './site-node.ts';

const W = 1200;
const H = 630;
type Color = readonly [number, number, number];
const SKY: Color = [0xbf, 0xd9, 0xe8];
const INK: Color = [0x14, 0x20, 0x2b];
const QUIET: Color = [0x43, 0x57, 0x6a];
const GRASS: Color = [0x4f, 0x9a, 0x4a];
const SOIL: Color = [0x5f, 0x42, 0x30];
const GROUND = 44;

const rgb = new Uint8Array(W * H * 3);
function rect(x: number, y: number, w: number, h: number, color: Color): void {
  for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) {
    for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) rgb.set(color, (j * W + i) * 3);
  }
}
function text(line: string, x: number, y: number, scale: number, color: Color): void {
  for (const [i, letter] of [...line].entries()) {
    for (const [row, bits] of [...(glyphs[letter] ?? glyphs['?'])].entries()) {
      for (let col = 0; col < 3; col++) {
        if (Number(bits) & (4 >> col)) rect(x + (i * 4 + col) * scale, y + row * scale, scale, scale, color);
      }
    }
  }
}

rect(0, 0, W, H, SKY);
rect(0, H - GROUND, W, 14, GRASS);
rect(0, H - GROUND + 14, W, GROUND - 14, SOIL);

// The mark and the name.
const MARK_SCALE = 5;
for (const [y, row] of MARK.entries()) {
  for (const [x, cell] of [...row].entries()) rect(72 + x * MARK_SCALE, 64 + y * MARK_SCALE, MARK_SCALE, MARK_SCALE, COLORS[cell]);
}
text('CODECRANE', 72 + 16 * MARK_SCALE + 24, 64 + 22, 7, INK);

text('YOUR CODE,', 72, 222, 11, INK);
text('AS A BUILDING', 72, 222 + 7 * 11, 11, INK);
text('IT GROWS AS YOU AND YOUR', 72, 412, 5, QUIET);
text('CODING AGENT WRITE CODE.', 72, 412 + 7 * 5, 5, QUIET);

// A building mid-construction, standing on the ground line at the right.
const { Site, close } = await loadSite();
const site = new Site();
site.archetype = 'tower';
site.seed = 11;
site.setMetrics({
  modules: [
    { name: 'src', files: 16, loc: 1900 },
    { name: 'api', files: 6, loc: 500 },
    { name: 'tests', files: 5, loc: 400 },
  ],
  failingTests: 0,
});
site.settle();
// One more burst of code, so the crane is caught at work on the next floor.
site.setMetrics({
  modules: [
    { name: 'src', files: 17, loc: 2300 },
    { name: 'api', files: 6, loc: 500 },
    { name: 'tests', files: 5, loc: 400 },
  ],
  failingTests: 0,
});
for (let i = 0; i < 40; i++) site.update(0.1);
const frame = site.render();
await close();

const room = { width: 520, height: H - GROUND - 30 };
const scale = Math.max(1, Math.floor(Math.min(room.width / frame.width, room.height / frame.height)));
const left = W - 72 - frame.width * scale;
const top = H - GROUND + 10 - frame.height * scale;
for (let y = 0; y < frame.height; y++) {
  for (let x = 0; x < frame.width; x++) {
    const from = (y * frame.width + x) * 4;
    if (frame.data[from + 3] === 0) continue;
    rect(left + x * scale, top + y * scale, scale, scale, [frame.data[from], frame.data[from + 1], frame.data[from + 2]]);
  }
}

writeFileSync(resolve('web/public/card.png'), png(W, H, rgb, 1));
console.log(`web/public/card.png: ${W} x ${H}, building at ${scale}x`);
