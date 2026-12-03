// GIF89a with a single palette, sparse frame rectangles and GIF's LSB-first LZW.
const TRANSPARENT = 0;

interface Ink {
  color: number;
  count: number;
}

function channel(color: number, shift: number): number {
  return (color >>> shift) & 255;
}

/** Keep all colors when they fit. Otherwise split weighted color ranges into palette entries. */
export function palette(histogram: Map<number, number>, finalColors = new Set<number>()) {
  // The global table has one entry for transparent frame differences.
  const exact = finalColors.size <= 255 ? finalColors : new Set<number>();
  const available = 255 - exact.size;
  const colors = [...histogram].filter(([color]) => !exact.has(color)).map(([color, count]) => ({ color, count }));
  const boxes: Ink[][] = [];
  if (available > 0 && colors.length > available) {
    boxes.push(colors);
    while (boxes.length < available) {
      let best = -1;
      let axis = 0;
      let score = -1;
      for (const [i, box] of boxes.entries()) {
        if (box.length < 2) continue;
        for (const shift of [0, 8, 16]) {
          let low = 255;
          let high = 0;
          let weight = 0;
          for (const { color, count } of box) {
            const value = channel(color, shift);
            low = Math.min(low, value);
            high = Math.max(high, value);
            weight += count;
          }
          const priority = (high - low) * Math.sqrt(weight);
          if (priority > score) {
            best = i;
            axis = shift;
            score = priority;
          }
        }
      }
      const box = boxes[best].sort((a, b) => channel(a.color, axis) - channel(b.color, axis));
      const half = box.reduce((sum, ink) => sum + ink.count, 0) / 2;
      let split = 0;
      let weight = 0;
      do { weight += box[split++].count; } while (weight < half && split < box.length - 1);
      boxes.splice(best, 1, box.slice(0, split), box.slice(split));
    }
  } else if (available > 0) {
    boxes.push(...colors.map((ink) => [ink]));
  }
  const indices = new Map<number, number>();
  const table = [0, ...exact];
  for (let i = 1; i < table.length; i++) indices.set(table[i], i);
  const average = (box: Ink[], shift: number, weight: number) =>
    Math.round(box.reduce((sum, ink) => sum + channel(ink.color, shift) * ink.count, 0) / weight);
  for (const box of boxes) {
    for (const ink of box) indices.set(ink.color, table.length);
    const weight = box.reduce((sum, ink) => sum + ink.count, 0);
    table.push(average(box, 0, weight) | (average(box, 8, weight) << 8) | (average(box, 16, weight) << 16));
  }
  if (available === 0) {
    for (const { color } of colors) {
      let nearest = 1;
      let distance = Infinity;
      for (let i = 1; i < table.length; i++) {
        const other = table[i];
        const delta = (channel(color, 0) - channel(other, 0)) ** 2
          + (channel(color, 8) - channel(other, 8)) ** 2
          + (channel(color, 16) - channel(other, 16)) ** 2;
        if (delta < distance) {
          nearest = i;
          distance = delta;
        }
      }
      indices.set(color, nearest);
    }
  }
  return { indices, table };
}

function lzw(pixels: Iterable<number>, minimum: number): Buffer {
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

  const codes = new Map<number, number>();
  emit(clear);
  let prefix = -1;
  for (const pixel of pixels) {
    if (prefix === -1) {
      prefix = pixel;
      continue;
    }
    const key = prefix * 256 + pixel;
    const hit = codes.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      codes.clear();
      width = minimum + 1;
      next = end + 1;
    } else {
      // The decoder adds this entry after it reads the following code.
      if (next === 1 << width) width++;
      codes.set(key, next++);
    }
    prefix = pixel;
  }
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
  size: number;

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly scale: number,
    table: number[],
    private readonly transparent: boolean,
  ) {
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

  add(frame: Uint8Array, delay: number): void {
    const { width, height, scale, previous, transparent } = this;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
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
    const pixels = function* (): Generator<number> {
      for (let y = top; y <= bottom; y++) {
        const row = new Uint8Array((right - left + 1) * scale);
        for (let x = left; x <= right; x++) {
          const i = y * width + x;
          const index = !transparent && frame[i] === previous?.[i] ? TRANSPARENT : frame[i];
          row.fill(index, (x - left) * scale, (x - left + 1) * scale);
        }
        for (let dy = 0; dy < scale; dy++) yield* row;
      }
    };
    const data = lzw(pixels(), this.minimum);
    this.parts.push(head, data);
    this.size += head.length + data.length;
    this.previous = frame;
  }

  finish(): Buffer {
    return Buffer.concat([...this.parts, Buffer.from([0x3b])], this.size);
  }
}
