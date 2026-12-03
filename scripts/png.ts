// Pictures laid out on a sheet and written as a PNG, with nothing but Node.

import { deflateSync } from 'node:zlib';

const SKY = [0xbf, 0xd9, 0xe8];
const GAP = 6;

/** CRC-32, as PNG wants it. */
function crc(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}

/** Writes RGB pixels as a PNG, each one drawn `scale` pixels wide and high. */
export function png(width: number, height: number, rgb: Uint8Array, scale: number): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * scale * 3);
    for (let x = 0; x < width * scale; x++) {
      const from = (y * width + Math.floor(x / scale)) * 3;
      row.set(rgb.subarray(from, from + 3), 1 + x * 3);
    }
    for (let k = 0; k < scale; k++) rows.push(row);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width * scale, 0);
  head.writeUInt32BE(height * scale, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ]);
}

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
