// GIF89a with a single palette, sparse frame rectangles and GIF's LSB-first LZW.
const TRANSPARENT = 0;

/** Reserve index zero for transparency, keeping the legacy order when all inks fit. */
export function palette(histogram: Map<number, number>, finalColors = new Set<number>()) {
  const reduced = histogram.size > 255;
  const kept = reduced
    ? [...histogram.keys()].sort((a, b) => histogram.get(b)! - histogram.get(a)!
      || Number(finalColors.has(b)) - Number(finalColors.has(a)) || a - b).slice(0, 255)
    : [...finalColors, ...[...histogram.keys()].filter((color) => !finalColors.has(color))];
  const table = [0, ...kept];
  const indices = new Map(kept.map((color, i) => [color, i + 1]));
  for (const color of histogram.keys()) {
    if (indices.has(color)) continue;
    let nearest = 1;
    let distance = Infinity;
    const red = color & 255;
    for (let i = 1; i < table.length; i++) {
      const other = table[i];
      const otherRed = other & 255;
      const meanRed = (red + otherRed) / 512;
      const delta = (2 + meanRed) * (red - otherRed) ** 2
        + 4 * (((color >>> 8) & 255) - ((other >>> 8) & 255)) ** 2
        + (3 - meanRed) * ((color >>> 16) - (other >>> 16)) ** 2;
      if (delta < distance) {
        nearest = i;
        distance = delta;
      }
    }
    indices.set(color, nearest);
  }
  return { indices, table, reduced };
}

function lzw(writePixels: (write: (pixel: number) => void) => void, minimum: number, codes: Uint32Array): Buffer {
  const clear = 1 << minimum;
  const end = clear + 1;
  let next = end + 1;
  let width = minimum + 1;
  let bits = 0;
  let value = 0;
  const parts: Buffer[] = [Buffer.from([minimum])];
  let block = Buffer.alloc(256);
  let length = 1;
  const byte = (n: number): void => {
    block[length++] = n;
    if (length === 256) flush();
  };
  const flush = (): void => {
    block[0] = length - 1;
    parts.push(block.subarray(0, length));
    block = Buffer.alloc(256);
    length = 1;
  };
  const emit = (code: number): void => {
    value |= code << bits;
    bits += width;
    while (bits >= 8) {
      byte(value & 255);
      value >>>= 8;
      bits -= 8;
    }
  };

  codes.fill(0);
  emit(clear);
  let prefix = -1;
  writePixels((pixel) => {
    if (prefix === -1) {
      prefix = pixel;
      return;
    }
    const key = prefix * 256 + pixel;
    // An entry packs a 20-bit prefix/pixel key and a 12-bit LZW code.
    let slot = Math.imul(key, 0x9e3779b1) >>> 19;
    while (codes[slot] !== 0) {
      const entry = codes[slot];
      if (entry >>> 12 === key) {
        prefix = entry & 4095;
        return;
      }
      slot = (slot + 1) & 8191;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      codes.fill(0);
      width = minimum + 1;
      next = end + 1;
    } else {
      // The decoder adds this entry after it reads the following code.
      if (next === 1 << width) width++;
      codes[slot] = (key << 12) | next++;
    }
    prefix = pixel;
  });
  emit(prefix);
  if (width < 12 && next === 1 << width) width++;
  emit(end);
  if (bits > 0) byte(value);
  if (length > 1) flush();
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

export class Gif {
  private parts: Buffer[];
  private previous: Uint8Array | undefined;
  private readonly minimum: number;
  private readonly codes = new Uint32Array(8192);
  size: number;

  private readonly width: number;
  private readonly height: number;
  private readonly scale: number;
  private readonly transparent: boolean;

  constructor(width: number, height: number, scale: number, table: number[], transparent: boolean) {
    this.width = width;
    this.height = height;
    this.scale = scale;
    this.transparent = transparent;
    const depth = Math.max(1, Math.ceil(Math.log2(table.length)));
    this.minimum = Math.max(2, depth);
    const head = Buffer.alloc(13 + 3 * (1 << depth));
    head.write('GIF89a');
    head.writeUInt16LE(width * scale, 6);
    head.writeUInt16LE(height * scale, 8);
    head[10] = 0xf0 | (depth - 1);
    table.forEach((color, i) => head.writeUIntLE(color, 13 + i * 3, 3));
    this.parts = [head, Buffer.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0])];
    this.size = this.parts.reduce((sum, part) => sum + part.length, 1);
  }

  add(frame: Uint8Array, delay: number, previous = this.previous): void {
    const { width, height, scale, transparent } = this;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < height && (frame !== previous || transparent); y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (frame[i] === (transparent ? TRANSPARENT : previous?.[i])) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < 0) left = top = right = bottom = 0;
    const head = Buffer.from([0x21, 0xf9, 4, transparent ? 9 : 5, 0, 0, TRANSPARENT, 0,
      0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    head.writeUInt16LE(delay, 4);
    head.writeUInt16LE(left * scale, 9);
    head.writeUInt16LE(top * scale, 11);
    head.writeUInt16LE((right - left + 1) * scale, 13);
    head.writeUInt16LE((bottom - top + 1) * scale, 15);
    const data = lzw((write) => {
      const row = new Uint8Array((right - left + 1) * scale);
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const i = y * width + x;
          const index = !transparent && frame[i] === previous?.[i] ? TRANSPARENT : frame[i];
          row.fill(index, (x - left) * scale, (x - left + 1) * scale);
        }
        for (let dy = 0; dy < scale; dy++) {
          for (let x = 0; x < row.length; x++) write(row[x]);
        }
      }
    }, this.minimum, this.codes);
    this.parts.push(head, data);
    this.size += head.length + data.length;
    this.previous = frame;
  }

  finish(): Buffer {
    return Buffer.concat([...this.parts, Buffer.from([0x3b])], this.size);
  }
}
