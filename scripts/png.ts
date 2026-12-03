// Pictures laid out on a sheet and written as a PNG, with nothing but Node.

import { png } from '../src/core/export/png.ts';
export { png };

const SKY = [0xbf, 0xd9, 0xe8];
const GAP = 6;

/** A PNG of the frames in rows, each standing on the bottom of its cell, at twice their size. A last row that is not full is centered. */
export function sheet(frames: ImageData[], columns = 4): Buffer {
  const cell = Math.max(...frames.map((f) => f.width)) + GAP;
  const rows = Array.from({ length: Math.ceil(frames.length / columns) }, (_, r) =>
    frames.slice(r * columns, (r + 1) * columns),
  );
  const heights = rows.map((row) => Math.max(...row.map((f) => f.height)) + GAP);
  const width = cell * columns + GAP;
  const height = heights.reduce((a, b) => a + b, GAP);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = SKY[i % 3];

  let bottom = 0;
  rows.forEach((row, r) => {
    bottom += heights[r];
    const start = GAP + (((columns - row.length) * cell) >> 1);
    row.forEach((f, c) => {
      const left = start + c * cell + ((cell - GAP - f.width) >> 1);
      const top = bottom - f.height;
      for (let y = 0; y < f.height; y++) {
        for (let x = 0; x < f.width; x++) {
          const from = (y * f.width + x) * 4;
          const to = ((top + y) * width + left + x) * 3;
          const alpha = f.data[from + 3] / 255;
          for (let k = 0; k < 3; k++) rgb[to + k] = Math.round(f.data[from + k] * alpha + rgb[to + k] * (1 - alpha));
        }
      }
    });
  });
  return png(width, height, rgb, 2);
}

/** A square PNG with one frame in the middle, `size` pixels wide before it is doubled. */
export function icon(frame: ImageData, size: number): Buffer {
  const rgb = new Uint8Array(size * size * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = SKY[i % 3];
  const left = (size - frame.width) >> 1;
  const top = (size - frame.height) >> 1;
  if (left < 0 || top < 0) throw new Error(`${frame.width} x ${frame.height} does not fit in ${size}`);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const from = (y * frame.width + x) * 4;
      if (frame.data[from + 3] === 0) continue;
      rgb.set(frame.data.subarray(from, from + 3), ((top + y) * size + left + x) * 3);
    }
  }
  return png(size, size, rgb, 2);
}
