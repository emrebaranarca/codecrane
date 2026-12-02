import { type Paint, type PixelBuffer, SKIP, shade } from '../engine/pixels';
import { type Archetype, FH, type Footing, type MassView } from './archetype';
import { C, L } from './palette';

/**
 * A crack pixel's key. `u` is counted from the middle of the face, so a crack
 * stays put on a wall whose floors are not all the same width.
 */
export const crackKey = (face: number, u: number, z: number): number =>
  face * 1_000_000 + (u + 500) * 1000 + z;

/** How far a floor is set in from the footprint, in whole units, leaving at least two units of wall. */
export function insetAt(arch: Archetype, m: Footing, floor: number): number {
  if (arch.inset === undefined) return 0;
  const most = Math.floor((Math.min(m.w, m.d) - 2) / 2);
  return Math.max(0, Math.min(most, Math.floor(arch.inset(m, floor))));
}

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n);

/**
 * Paint for one floor of one face. Columns at or beyond `cols` are still
 * under construction: steel frame behind orange safety netting.
 */
function wall(m: MassView, arch: Archetype, floor: number, face: 0 | 1, cols: number): Paint {
  const finished = arch.facade(m, floor, face);
  const light = face === 0 ? L.left : L.right;
  const steel = shade(C.slate, light);
  const net = shade(C.orange, light + 0.1);
  const cracks = m.cracks;
  const base = floor * FH;
  // Half the face's width in pixels.
  const half = face === 0 ? m.w : m.d;
  return (u, v) => {
    if (u >= cols) {
      if (v === FH - 1 || u % 6 === 0) return steel;
      return ((u + v) & 1) === 0 ? net : SKIP;
    }
    const color = finished(u, v);
    if (color !== SKIP && cracks !== null && cracks.has(crackKey(face, u - half, base + v))) return C.ink;
    return color;
  };
}

/** The building as one floor sees it: its footprint drawn in by that floor's inset. */
function floorOf(m: MassView, arch: Archetype, floor: number): MassView {
  const inset = insetAt(arch, m, floor);
  if (inset === 0) return m;
  return {
    ...m,
    x: m.x + inset,
    y: m.y + inset,
    w: m.w - 2 * inset,
    d: m.d - 2 * inset,
    door: m.door < 0 ? -1 : m.door - 2 * inset,
  };
}

export function drawMass(pb: PixelBuffer, m: MassView, arch: Archetype): void {
  const full = Math.floor(m.built + 1e-4);
  const frac = m.built - full;
  const partial = frac > 1e-3;

  for (let f = 0; f < full; f++) {
    const v = floorOf(m, arch, f);
    pb.left(v.x, v.x + v.w, v.y + v.d, f * FH, (f + 1) * FH, wall(v, arch, f, 0, 2 * v.w));
    pb.right(v.x + v.w, v.y, v.y + v.d, f * FH, (f + 1) * FH, wall(v, arch, f, 1, 2 * v.d));
    // Where the next floor steps back, this one's top shows as a ledge.
    if (f + 1 < full + (partial ? 1 : 0) && floorOf(m, arch, f + 1).w < v.w) {
      pb.top(v.x, v.x + v.w, v.y, v.y + v.d, (f + 1) * FH, shade(v.wall, 0.96));
    }
    arch.trim?.(pb, v, f, f * FH);
  }

  const z = full * FH;
  if (partial) {
    const v = floorOf(m, arch, full);
    // The wall wraps around: left face first, then the right face.
    const colsL = Math.round(clamp01(frac * 2) * 2 * v.w);
    const colsR = Math.round(clamp01(frac * 2 - 1) * 2 * v.d);
    deck(pb, v, z);
    pb.left(v.x, v.x + v.w, v.y + v.d, z, z + FH, wall(v, arch, full, 0, colsL));
    pb.right(v.x + v.w, v.y, v.y + v.d, z, z + FH, wall(v, arch, full, 1, colsR));
    return;
  }
  if (full === 0) return;
  const top = floorOf(m, arch, full - 1);
  if (Math.abs(m.built - m.target) > 1e-3) {
    deck(pb, top, z);
    rebar(pb, top, z);
    return;
  }
  arch.roof(pb, top, z);
}

/** Bare concrete slab of a floor that has no roof yet. */
function deck(pb: PixelBuffer, m: MassView, z: number): void {
  const dark = shade(C.concrete, 0.86);
  pb.top(m.x, m.x + m.w, m.y, m.y + m.d, z, (x, y) =>
    (x - m.x) % 3 === 0 || (y - m.y) % 3 === 0 ? dark : C.concrete,
  );
}

/** Rebar stubs waiting for the next floor. */
function rebar(pb: PixelBuffer, m: MassView, z: number): void {
  const c = shade(C.orange, 0.8);
  for (let x = m.x; x < m.x + m.w; x += 3) {
    for (let y = m.y; y < m.y + m.d; y += 3) {
      const edge = x === m.x || y === m.y || x + 3 >= m.x + m.w || y + 3 >= m.y + m.d;
      if (!edge) continue;
      for (let k = 0; k < 3; k++) pb.point(x + 1, y + 1, z + k, c);
    }
  }
}
