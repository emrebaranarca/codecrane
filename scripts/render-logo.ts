// Draws the CodeCrane mark: a tower crane whose mast, jib and the floor it is
// building make the letter C, lifting one block into place.
//
//   node scripts/render-logo.ts
//
// Writes web/public/icon.png (the site) and vscode/icon.png (the extension).

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { png } from './png.ts';

/** `#` crane and floor, `o` the block on the hook, `w` a lit window, `.` the yellow ground. */
const MARK = [
  '................',
  '................',
  '...##...........',
  '..############..',
  '..############..',
  '...##......#....',
  '...##......#....',
  '...##.....ooo...',
  '...##.....ooo...',
  '...##...........',
  '...##...........',
  '...###########..',
  '...##w#w#w#w##..',
  '...###########..',
  '................',
  '................',
];
const COLORS: Record<string, [number, number, number]> = {
  '.': [0xf2, 0xb0, 0x1e],
  '#': [0x14, 0x20, 0x2b],
  o: [0xff, 0xff, 0xff],
  w: [0xf2, 0xb0, 0x1e],
};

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
