// Isometric pixel rasterizer with a depth buffer.
//
// World units map to the screen as  sx = 2 * (x - y),  sy = x + y - z,
// which gives the classic 2:1 pixel-art staircase. x runs right-down, y runs
// left-down, z is up and is measured in pixels. Only the three faces that
// point at the viewer are ever drawn: top, left (y = max) and right (x = max).
//
// Every pixel carries a depth of x + y + z, so shapes can be drawn in any
// order and still overlap correctly.

/** A packed 0xAABBGGRR pixel (little-endian RGBA). */
export type Color = number;

/** Returned by a paint function to leave a pixel untouched (a hole). */
export const SKIP = -1;

/** A flat color, or a function of face-local coordinates returning a color or SKIP. */
export type Paint = Color | ((a: number, b: number) => number);

export function rgb(r: number, g: number, b: number): Color {
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function hex(s: string): Color {
  const n = parseInt(s.slice(1), 16);
  return rgb(n >> 16, (n >> 8) & 255, n & 255);
}

/** Darken (f < 1) or lighten toward white (f > 1). */
export function shade(c: Color, f: number): Color {
  let r = c & 255;
  let g = (c >> 8) & 255;
  let b = (c >> 16) & 255;
  if (f <= 1) {
    r *= f;
    g *= f;
    b *= f;
  } else {
    const t = Math.min(1, f - 1);
    r += (255 - r) * t;
    g += (255 - g) * t;
    b += (255 - b) * t;
  }
  return rgb(r | 0, g | 0, b | 0);
}

export class PixelBuffer {
  readonly image: ImageData;
  private readonly px: Uint32Array;
  private readonly zb: Float32Array;
  /** Screen position of the world origin. */
  ox = 0;
  oy = 0;

  constructor(readonly w: number, readonly h: number) {
    this.image = new ImageData(w, h);
    this.px = new Uint32Array(this.image.data.buffer);
    this.zb = new Float32Array(w * h).fill(-Infinity);
  }

  clear(): void {
    this.px.fill(0);
    this.zb.fill(-Infinity);
  }

  /** Reuse a finished layer, including its depth. Only scan its painted runs on later frames. */
  layer(): (target: PixelBuffer) => void {
    const runs: { x: number; y: number; start: number; end: number }[] = [];
    for (let y = 0; y < this.h; y++) {
      const row = y * this.w;
      let x = 0;
      while (x < this.w) {
        if (this.px[row + x] === 0) {
          x++;
          continue;
        }
        const start = x++;
        while (x < this.w && this.px[row + x] !== 0) x++;
        runs.push({ x: start, y, start: row + start, end: row + x });
      }
    }
    return (target) => {
      const dx = target.ox - this.ox;
      const dy = target.oy - this.oy;
      for (const run of runs) {
        const x = run.x + dx;
        const y = run.y + dy;
        if (y < 0 || y >= target.h) continue;
        const first = Math.max(run.start, run.start - x);
        const end = Math.min(run.end, run.start + target.w - x);
        const shift = y * target.w + x - run.start;
        for (let i = first; i < end; i++) {
          const dest = i + shift;
          const z = this.zb[i];
          if (z < target.zb[dest]) continue;
          target.zb[dest] = z;
          target.px[dest] = this.px[i];
        }
      }
    };
  }

  private put(sx: number, sy: number, depth: number, c: number): void {
    if (c === SKIP || sx < 0 || sy < 0 || sx >= this.w || sy >= this.h) return;
    const i = sy * this.w + sx;
    if (depth >= this.zb[i]) {
      this.zb[i] = depth;
      this.px[i] = c;
    }
  }

  /** A single pixel at a world position. */
  point(x: number, y: number, z: number, c: Color): void {
    const row = Math.floor(x + y - z);
    this.put(this.ox + Math.floor(2 * (x - y)), this.oy + row, row + 2 * z, c);
  }

  /** Horizontal face at height z. Paint receives the world cell (x, y). */
  top(x0: number, x1: number, y0: number, y1: number, z: number, paint: Paint): void {
    const flat = typeof paint === 'number';
    for (let p = 2 * (x0 - y1); p < 2 * (x1 - y0); p++) {
      const h = p >> 1;
      const from = Math.max(2 * x0 - h - 1, 2 * y0 + h);
      const to = Math.min(2 * y1 + h, 2 * x1 - h - 1);
      for (let r = from; r < to; r++) {
        const c = flat ? paint : paint((r + h + 1) >> 1, (r - h) >> 1);
        this.put(this.ox + p, this.oy + r - z, r + z, c);
      }
    }
  }

  /**
   * Vertical face at y, spanning x0..x1. Paint receives (u, v): u is the pixel
   * column counted from the face's left edge, v the pixel height above z0.
   */
  left(x0: number, x1: number, y: number, z0: number, z1: number, paint: Paint): void {
    const flat = typeof paint === 'number';
    const p0 = 2 * (x0 - y);
    const height = z1 - z0;
    for (let p = p0; p < 2 * (x1 - y); p++) {
      const start = 2 * y + (p >> 1) - z1;
      for (let k = 0; k < height; k++) {
        const v = height - 1 - k;
        const c = flat ? paint : paint(p - p0, v);
        this.put(this.ox + p, this.oy + start + k, start + k + 2 * (z0 + v) + 1, c);
      }
    }
  }

  /**
   * Vertical face at x, spanning y0..y1. Paint receives (u, v): u is the pixel
   * column counted from the front corner (y1), v the pixel height above z0.
   */
  right(x: number, y0: number, y1: number, z0: number, z1: number, paint: Paint): void {
    const flat = typeof paint === 'number';
    const p0 = 2 * (x - y1);
    const height = z1 - z0;
    for (let p = p0; p < 2 * (x - y0); p++) {
      const start = 2 * x - (p >> 1) - 1 - z1;
      for (let k = 0; k < height; k++) {
        const v = height - 1 - k;
        const c = flat ? paint : paint(p - p0, v);
        this.put(this.ox + p, this.oy + start + k, start + k + 2 * (z0 + v) + 1, c);
      }
    }
  }

  /** A box with its corner at (x, y, z) and size w * d * h. */
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    top: Paint,
    left: Paint,
    right: Paint,
  ): void {
    this.left(x, x + w, y + d, z, z + h, left);
    this.right(x + w, y, y + d, z, z + h, right);
    this.top(x, x + w, y, y + d, z + h, top);
  }
}
