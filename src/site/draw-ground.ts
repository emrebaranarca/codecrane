import type { DeliveryStrip, Scene } from './archetype';
import { type Color, type Paint, type PixelBuffer, shade } from '../engine/pixels';
import { hash3 } from '../engine/hash';
import { C, L } from './palette';

/** Thickness of the soil slab the plot sits on, in pixels. */
export const SOIL = 6;

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Surface colors of a plot. Each function gets a cell and a stable random number for it. */
export interface GroundTheme {
  /** The two-cell rim around the plot. */
  border(x: number, y: number, h: number): Color;
  /** Everything inside the rim that is not a pad or the walkway. */
  yard(x: number, y: number, h: number): Color;
  /** The walkway from the front door. Packed dirt unless a theme says otherwise. */
  walk?(x: number, y: number, h: number): Color;
  /**
   * The cut edge of the plot, for a given light: face 0 runs along x, face 1
   * along y from the front corner. Soil under grass unless a theme says otherwise.
   */
  side?(light: number, face: 0 | 1): Paint;
}

/** Soil with stones in it, under a strip of grass. */
export const soilSide = (light: number) => (u: number, v: number): Color => {
  if (v === SOIL - 1) return shade(C.green, light - 0.1);
  if (v < 2) return shade(C.soilDark, light);
  return shade(hash3(u, v, 3) > 0.93 ? C.soilDark : C.soil, light);
};

/** A grass rim, shared by every theme. */
export const grass = (_x: number, _y: number, h: number): Color =>
  h < 0.1 ? C.lime : h > 0.9 ? C.teal : C.green;

/** The plot: rim, yard, concrete pads under the buildings, and an optional walkway. */
export function drawGround(
  pb: PixelBuffer,
  b: Rect,
  pads: Rect[],
  theme: GroundTheme,
  path: { x0: number; x1: number; y0: number } | null = null,
): void {
  const padDark = shade(C.concrete, 0.9);
  pb.top(b.x0, b.x1, b.y0, b.y1, 0, (x, y) => {
    for (const p of pads) {
      if (x >= p.x0 && x < p.x1 && y >= p.y0 && y < p.y1) {
        return x === p.x0 || y === p.y0 ? padDark : C.concrete;
      }
    }
    const h = hash3(x, y, 7);
    if (path !== null && x >= path.x0 && x < path.x1 && y >= path.y0 && y < b.y1 - 1) {
      if (theme.walk !== undefined) return theme.walk(x, y, h);
      return h < 0.2 ? C.dirtDark : C.dirt;
    }
    const rim = x < b.x0 + 2 || x >= b.x1 - 2 || y < b.y0 + 2 || y >= b.y1 - 2;
    return rim ? theme.border(x, y, h) : theme.yard(x, y, h);
  });

  const edge = theme.side ?? soilSide;
  pb.left(b.x0, b.x1, b.y1, -SOIL, 0, edge(L.left + 0.08, 0));
  pb.right(b.x1, b.y0, b.y1, -SOIL, 0, edge(L.right + 0.08, 1));
}

/** Height of the retaining wall above the surrounding water. */
export const WORK_QUAY_Z = 2;

/** A masonry apron tied into the side of a bank or island. */
export function drawWorkQuay(pb: PixelBuffer, b: Rect): void {
  const stone = shade(C.concrete, 0.78);
  const cap = shade(C.concrete, 0.91);
  const face = (light: number) => (u: number, v: number): Color =>
    shade(v >= SOIL - 2 ? cap : stone, v === 1 || u % 8 === 0 ? light * 0.8 : light);
  pb.box(b.x0, b.y0, -SOIL, b.x1 - b.x0, b.y1 - b.y0, SOIL + WORK_QUAY_Z, cap, face(L.left), face(L.right));
}

/** Put the strip and its parking bay on a quay rooted in the island. */
export function islandDeliveryStrip(s: Scene): DeliveryStrip {
  const x = s.bounds.x1 - 8;
  const y = Math.max(s.bounds.y0 + 2, s.hut.y - 19);
  return {
    x, y,
    quay: { x0: s.built.x1 - 1, y0: y, x1: s.bounds.x1, y1: y + 20 },
  };
}
