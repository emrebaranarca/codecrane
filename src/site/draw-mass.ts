import { type Paint, type PixelBuffer, SKIP, shade } from '../engine/pixels';
import { type Archetype, FH, type MassView } from './archetype';
import { C, L } from './palette';

export const crackKey = (face: number, u: number, z: number): number =>
  face * 1_000_000 + u * 1000 + z;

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
  return (u, v) => {
    if (u >= cols) {
      if (v === FH - 1 || u % 6 === 0) return steel;
      return ((u + v) & 1) === 0 ? net : SKIP;
    }
    if (cracks !== null && cracks.has(crackKey(face, u, base + v))) return C.ink;
    return finished(u, v);
  };
}

export function drawMass(pb: PixelBuffer, m: MassView, arch: Archetype): void {
  const full = Math.floor(m.built + 1e-4);
  const frac = m.built - full;
  const partial = frac > 1e-3;
  const x1 = m.x + m.w;
  const y1 = m.y + m.d;

  for (let f = 0; f < full; f++) {
    pb.left(m.x, x1, y1, f * FH, (f + 1) * FH, wall(m, arch, f, 0, 2 * m.w));
    pb.right(x1, m.y, y1, f * FH, (f + 1) * FH, wall(m, arch, f, 1, 2 * m.d));
  }

  const z = full * FH;
  if (partial) {
    // The wall wraps around: left face first, then the right face.
    const colsL = Math.round(clamp01(frac * 2) * 2 * m.w);
    const colsR = Math.round(clamp01(frac * 2 - 1) * 2 * m.d);
    deck(pb, m, z);
    pb.left(m.x, x1, y1, z, z + FH, wall(m, arch, full, 0, colsL));
    pb.right(x1, m.y, y1, z, z + FH, wall(m, arch, full, 1, colsR));
    return;
  }
  if (full === 0) return;
  if (Math.abs(m.built - m.target) > 1e-3) {
    deck(pb, m, z);
    rebar(pb, m, z);
    return;
  }
  arch.roof(pb, m, z);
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
