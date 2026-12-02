// Shapes several kinds of building share.

import { type Color, type PixelBuffer, shade } from '../engine/pixels';
import { hash3 } from '../engine/hash';
import type { MassView } from './archetype';
import { crackKey } from './crack';
import { C, L } from './palette';

/**
 * A stepped pyramid over a rectangle: each layer one unit smaller on every
 * side. `rise` is the height of a layer in pixels. Returns the total height.
 */
export function pyramid(
  pb: PixelBuffer,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  color: Color,
  rise = 2,
): number {
  let k = 0;
  for (; w - 2 * k > 0 && d - 2 * k > 0; k++) {
    pb.box(x + k, y + k, z + k * rise, w - 2 * k, d - 2 * k, rise, color, shade(color, L.left), shade(color, L.right));
  }
  return k * rise;
}

/** A flag on a pole. It flutters: the cloth changes shape twice a second. */
export function flag(pb: PixelBuffer, x: number, y: number, z: number, color: Color, time: number, pole = 8): void {
  for (let k = 0; k < pole; k++) pb.point(x, y, z + k, C.dusk);
  const out = Math.floor(time * 2) % 2 === 0;
  pb.box(x, y + 1, z + pole - 3, 1, out ? 3 : 2, 3, color, color, shade(color, 0.8));
  if (out) pb.point(x, y + 3.5, z + pole - 2, shade(color, 0.9));
}

const SEA = [0x2f, 0x6f, 0xb0];

/** The color of open water at a cell. It glints, and the glints drift with time. */
export function water(x: number, y: number, time: number, light = 1): Color {
  const drift = Math.floor(time * 0.9);
  const h = hash3(x + drift, y - drift, 31);
  const k = h < 0.1 ? 1.35 : h > 0.86 ? 0.84 : 1;
  const c = (v: number): number => Math.min(255, Math.round(v * k * light));
  return ((255 << 24) | (c(SEA[2]) << 16) | (c(SEA[1]) << 8) | c(SEA[0])) >>> 0;
}

/** The face of a body of water seen from the side: darker with depth. */
export function waterSide(light: number) {
  return (_u: number, v: number): Color => water(0, 1000 + v, 0, light * (0.55 + v * 0.05));
}

/** Stone laid in courses: staggered blocks in two tones with mortar between. */
export function masonry(seed: number, a: Color, b: Color, joint: Color, course = 4, block = 6) {
  return (u: number, v: number): Color => {
    if (v % course === 0) return joint;
    const row = (v / course) | 0;
    const shifted = u + (row & 1) * (block >> 1);
    if (shifted % block === 0) return joint;
    return hash3(seed, (shifted / block) | 0, row) < 0.5 ? a : b;
  };
}

/** A solid's outline, from its foot (0) to its top (1): how wide it is, in units, and how high, in pixels. */
type Outline = (k: number) => { r: number; z: number };

/**
 * A round solid, turned around the vertical line through (x, y). `steps` is how
 * finely the outline is followed: about one for each pixel of its length.
 * Paint receives the angle, from 0 to 1 counted from the +x side toward +y,
 * and the height, and gives a color that is then lit.
 */
export function turned(
  pb: PixelBuffer,
  x: number,
  y: number,
  outline: Outline,
  steps: number,
  paint: (angle: number, z: number) => Color,
  m: MassView | null = null,
): void {
  for (let i = 0; i <= steps; i++) {
    const { r, z } = outline(i / steps);
    const next = outline(Math.min(1, (i + 1) / steps));
    const prev = outline(Math.max(0, (i - 1) / steps));
    // How far the surface leans back: 0 for a wall, 1 for a flat top. A unit is about 2.4 pixels.
    const back = Math.max(0, (prev.r - next.r) * 2.4);
    const up = back === 0 ? 0 : back / Math.hypot(back, Math.max(0, next.z - prev.z));
    const around = Math.max(4, Math.ceil(r * 24));
    for (let j = 0; j < around; j++) {
      const angle = j / around;
      const cos = Math.cos(angle * 2 * Math.PI);
      const sin = Math.sin(angle * 2 * Math.PI);
      // The far side of a wall is never seen.
      if (up < 0.1 && cos + sin < -0.2) continue;
      const side = (L.left + L.right) / 2 + ((L.left - L.right) / 2) * Math.max(-1, Math.min(1, (sin - cos) * 1.1));
      const light = side + (L.top - side) * up;
      // A few flat tones, not a smooth gradient.
      const lit = shade(paint(angle, z), Math.round(light * 14) / 14);
      pb.point(x + r * cos, y + r * sin, z, m !== null && cracked(m, r * cos, r * sin, z) ? C.ink : lit);
    }
  }
}

/** True where a crack runs over a round wall: cracks are laid out on the two flat faces of its footprint. */
function cracked(m: MassView, dx: number, dy: number, z: number): boolean {
  if (m.cracks === null) return false;
  const face = dy >= dx ? 0 : 1;
  return m.cracks.has(crackKey(face, Math.floor(face === 0 ? 2 * dx : -2 * dy), Math.floor(z)));
}

/** A flat round top. */
export function disc(pb: PixelBuffer, x: number, y: number, z: number, r: number, paint: Color): void {
  turned(pb, x, y, (k) => ({ r: r * (1 - k), z }), Math.ceil(r * 4), () => paint);
}
