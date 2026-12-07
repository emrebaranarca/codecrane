// Draws the CodeCrane mark: a tower crane whose mast, jib and the floor it is
// building make the letter C, lifting one block into place.
//
//   node scripts/render-logo.ts
//
// Writes web/public/icon.png (the site) and vscode/icon.png (the extension).

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { COLORS, MARK } from './mark.ts';
import { png } from './png.ts';

const size = MARK.length;
const pixels = new Uint8Array(size * size * 4);
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    // The four corner pixels stay clear, which rounds the square off.
    const corner = (x === 0 || x === size - 1) && (y === 0 || y === size - 1);
    pixels.set(corner ? [0, 0, 0, 0] : [...COLORS[MARK[y][x]], 255], (y * size + x) * 4);
  }
}
const icon = png(size, size, pixels, 20, 4);
for (const file of ['web/public/icon.png', 'vscode/icon.png']) writeFileSync(resolve(file), icon);
