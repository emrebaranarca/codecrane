import { type Paint, type PixelBuffer, SKIP, shade } from '../engine/pixels';
import { C, L } from './palette';

export const SCAFFOLD_STEPS = 32;

const steel = C.dusk;
const yellow = C.crane;
const timber = C.dirt;

interface Footprint {
  x: number;
  y: number;
  w: number;
  d: number;
}

function pointLine(
  pb: PixelBuffer, x: number, y: number, z: number, dx: number, dy: number, dz: number, color: number,
): void {
  const n = Math.max(2 * Math.abs(dx), 2 * Math.abs(dy), Math.abs(dz));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pb.point(x + dx * t, y + dy * t, z + dz * t, color);
  }
}

/** Wrap both visible faces, leaving the existing roof in the middle. */
export function drawScaffold(
  pb: PixelBuffer, { x, y, w, d }: Footprint, z: number, progress: number, wall: number,
): void {
  const step = Math.floor(SCAFFOLD_STEPS * progress);
  if (step <= 0) return;
  const reach = 3;
  const endX = x + w + reach;
  const endY = y + d + reach;

  // Anchor plates are fitted around the deck and staked around the footing
  // as the bays go up. Advance that work within each of the larger stages.
  const anchors = (): void => {
    const front = (w + reach) * 2;
    const side = (d + reach) * 2;
    const perimeter = front + side;
    const fitted = Math.ceil(step * 2 * perimeter / SCAFFOLD_STEPS);
    const upper = Math.min(perimeter, fitted);
    const lower = Math.max(0, fitted - perimeter);
    const band = (length: number, h: number, color: number): void => {
      for (let i = 0; i < length; i++) {
        if (i < front) pb.point(endX - i / 2, endY + 0.5, z + h, color);
        else pb.point(endX + 0.5, endY - (i - front) / 2, z + h, color);
      }
    };
    band(upper, 1, C.craneDark);
    band(lower, -1, C.sand);
  };
  const rise = Math.min(9, 4 + Math.max(0, Math.floor((step - 6) / 2)));
  const boarded = Math.min(1, Math.max(0, (step - 2) / 4));
  const built = Math.max(0, step - 16);
  const left = shade(wall, 1.63);
  const right = shade(left, 0.89);
  const seam = shade(left, 0.8);
  const mesh = shade(wall, 1.69);
  const meshThread = shade(mesh, 0.72);
  if (built > 0) {
    const courses = Math.min(8, Math.ceil(built * 8 / 13));
    const masonry = (width: number, color: number): Paint => (u, v) => {
      if (v === courses - 1 && built % 2 === 1 && u >= width) return SKIP;
      return v === courses - 1 ? C.white : v % 3 === 0 || (u + (v > 2 ? 3 : 0)) % 8 === 0 ? seam : color;
    };
    pb.left(x, endX - 1, endY - 1, z, z + courses, masonry(w, left));
    pb.right(endX - 1, y, endY - 1, z, z + courses, masonry(d, right));
  }

  const face = (length: number, side: boolean): void => {
    const bays = Math.max(1, Math.ceil(length / 4));
    const erected = Math.min(bays, Math.max(0, Math.ceil(bays * step / 6)));
    const deck = Math.ceil(length * boarded);
    const wrapped = Math.floor(bays * Math.max(0, built - 2) / 10);
    const paint = (u: number, v: number): number => {
      if (v === 0 || (rise >= 7 && v === rise - 2)) return steel;
      if (v === 1 || (rise >= 7 && v === rise - 1)) return yellow;
      if (step % 2 === 1 && u % 4 === 1 && v === rise - 3) return C.craneDark;
      return SKIP;
    };
    if (deck > 0) {
      if (side) {
        pb.top(endX - Math.max(2, reach), endX, endY - deck, endY, z, timber);
        pb.right(endX, endY - deck, endY, z, z + rise, paint);
      } else {
        pb.top(endX - deck, endX, endY - Math.max(2, reach), endY, z, C.sand);
        pb.left(endX - deck, endX, endY, z, z + rise, paint);
      }
    }

    const rail = (from: number, h: number, span: number, climb: number, color: number): void => {
      const at = side ? endX : endX - from;
      const bt = side ? endY - from : endY;
      pointLine(pb, at, bt, z + h, side ? 0 : -span, side ? -span : 0, climb, color);
    };
    if (!side && wrapped > 0) {
      const hang = 4;
      const coverage = Math.min(length, Math.round(wrapped * length / bays));
      pb.left(endX - coverage, endX, endY, z - hang, z + 8, (u, v) => {
        if (v === 0 || v === hang + 7 || u === 0 || u === 2 * coverage - 1) return steel;
        if (v === hang + 5 || v === hang + 6) return C.white;
        if (u % 8 === 0 || (u + v) % 7 === 0) return meshThread;
        return mesh;
      });
    }
    for (let bay = 0; bay <= erected; bay++) {
      const at = Math.round(bay * length / bays);
      if (bay > 0 && rise >= 6) {
        const before = Math.round((bay - 1) * length / bays);
        rail(before, 2, at - before, rise - 4, steel);
        rail(before, 3, at - before, rise - 4, C.craneDark);
      }
      rail(at, -3, 0, rise + (3), steel);
      rail(at + 0.5, -2, 0, rise + 2, yellow);
      if (bay % 2 === 0 || bay === erected) {
        if (side) pointLine(pb, endX - reach, endY - at, z - 4, reach, 0, 4, steel);
        else pointLine(pb, endX - at, endY - reach, z - 4, 0, reach, 4, steel);
      }
    }
  };
  face(w + reach, false);
  face(d + reach, true);
  anchors();
}

const materials = [C.red, C.crane, C.blue, C.mist];

/** Ten lines per delivery at first, followed by two linear stretches as the yard fills. */
export function deliveriesFor(lines: number): number {
  if (lines < 40) return Math.max(0, Math.floor(lines / 10));
  if (lines < 200) return 4 + Math.floor((lines - 40) / 40);
  return Math.min(16, 8 + Math.floor((lines - 200) / 225));
}

export function drawDeliveries(pb: PixelBuffer, x: number, y: number, count: number, strip = false, z = 0): void {
  const pad = shade(C.slate, 0.9);
  const w = strip ? 8 : 16;
  const d = strip ? 16 : 8;
  pb.box(x, y, z, w, d, 1, (a, b) => {
    const u = a - x;
    const v = b - y;
    if (u === 0 || v === 0 || u === w - 1 || v === d - 1) return C.sand;
    return (strip ? v : u) % 4 === 3 ? C.mist : pad;
  }, C.dusk, C.dusk);
  const pallet = shade(C.soil, 0.88);
  for (let i = 0; i < count; i++) {
    const along = (i % 4) * 4;
    const across = Math.floor(i / 4) * 2;
    const a = x + (strip ? across : along);
    const b = y + (strip ? 12 - along : 6 - across);
    const color = materials[i % materials.length];
    const left = shade(color, L.left);
    const band = shade(left, 0.78);
    const topBand = shade(color, 0.86);
    pb.box(a, b, z + 1, 2, 2, 1, pallet, pallet, C.soilDark);
    const tiers = i < 6 ? 1 : i < 10 ? 2 : 3;
    pb.box(a, b, z + 2, 2, 2, 3 * tiers,
      (x) => x === a ? color : topBand,
      (u, v) => u === 2 || (v % 3 === 0) ? band : left,
      (u, v) => shade(v % 3 === 0 || u === 1 ? band : color, L.right));
  }
}

/** Flatbed with a cab, its bed visible above the wheels. */
export function drawFlatbed(pb: PixelBuffer, x: number, y: number, z = 0): void {
  pb.top(x, x + 6, y, y + 4, z, shade(C.slate, 0.85));
  pb.box(x, y, z + 1, 6, 3, 1, C.dusk, C.ink, C.ink);
  pb.box(x, y, z + 2, 4, 3, 1, C.dirt, C.craneDark, C.soil);
  pb.box(x + 4, y, z + 2, 2, 3, 4, C.white,
    (_u, v) => v === 2 ? C.navy : C.concrete,
    (_u, v) => v === 2 ? C.sky : C.mist);
  for (const wheel of [x + 1, x + 5]) {
    pb.box(wheel, y + 3, z, 1, 1, 2, C.ink, C.ink, C.dusk);
    pb.point(wheel + 0.5, y + 4, z + 1, C.mist);
  }
  pb.point(x + 6, y + 2, z + 3, C.sand);
}

/** A new structure starts at the footing and gains a second lift above the first deck. */
export function drawGroundScaffold(pb: PixelBuffer, { x, y, w, d }: Footprint, progress: number, wall: number): void {
  const step = Math.floor(progress * SCAFFOLD_STEPS);
  if (step <= 0) return;
  const endX = x + w;
  const endY = y + d;
  const footing = shade(C.soilDark, 0.62);
  const fill = shade(wall, 1.65);
  const mortar = shade(fill, 0.75);
  const earth = shade(C.dirt, 1.1);
  const tarp = C.sky;

  pb.box(x, y, 0, w, d, 1, (a, b) => {
    const trench = a === x || a === endX - 1 || b === y || b === endY - 1;
    if (trench) return ((a + b) % 4 === 0 && a + b - x - y < step) ? C.sand : footing;
    return a === x + 1 || b === y + 1 ? shade(footing, 1.18) : earth;
  }, C.soilDark, C.soilDark);

  const height = step < 8 ? 3 + Math.floor(step / 2) : Math.min(17, 6 + Math.floor((step - 8) * 11 / 20));
  const courses = Math.max(0, Math.min(height - 2, step - 16 + (step >= 20 ? 1 : 0)));
  if (courses > 0) {
    const masonry = (color: number): Paint => (u, v) =>
      v === courses - 1 ? C.concrete : v % 3 === 0 || (u + 3 * Math.floor(v / 3)) % 8 === 0 ? mortar : color;
    pb.box(x + 1, y + 1, 1, w - 2, d - 2, courses, C.concrete, masonry(fill), masonry(shade(fill, L.left)));
  }

  const cage = (length: number, right: boolean): void => {
    const bays = Math.ceil(length / 3);
    const rail = (a: number, z: number, span: number, rise: number, color: number): void =>
      pointLine(pb, right ? endX : endX - a, right ? endY - a : endY, z,
        right ? 0 : -span, right ? -span : 0, rise, color);
    const erected = Math.min(bays, Math.floor(step * bays / 6));
    for (let deck = 1; deck < height; deck += 8) {
      if (deck > 1 && height < deck + 2) break;
      if (right) pb.top(endX - 1, endX, y, endY, deck, timber);
      else pb.top(x, endX, endY - 1, endY, deck, C.sand);
      rail(0, deck + 1, length, 0, steel);
      rail(0, deck + 2, length, 0, yellow);
    }
    if (step >= 8) {
      rail(0, height - 1, length, 0, steel);
      rail(0, height, length, 0, yellow);
    }
    for (let bay = 0; bay <= erected; bay++) {
      const at = Math.round(bay * length / bays);
      if (bay > 0 && step >= 8) {
        const before = Math.round((bay - 1) * length / bays);
        rail(before, 2, at - before, Math.min(6, height - 3), steel);
        rail(before, 3, at - before, Math.min(6, height - 3), C.craneDark);
        if (height >= 13) {
          rail(before, 10, at - before, height - 11, steel);
          rail(before, 11, at - before, height - 11, yellow);
        }
      }
      rail(at, 1, 0, height, steel);
      rail(at + 0.5, 1, 0, height - 1, yellow);
    }
    if (!right && step >= 22) {
      const cover = Math.min(length, Math.ceil((step - 21) * length / 12));
      pb.left(endX - cover, endX, endY + 0.5, 7, height, (u, v) => {
        if (v === 0 || u % 6 === 0) return steel;
        if (v >= height - 9) return C.white;
        return (u + v) % 5 === 0 ? shade(tarp, 0.76) : tarp;
      });
    }
  };
  cage(w, false);
  cage(d, true);

  // Keep the hoarding on the two street-facing edges of the footing.
  const panels = (color: number): Paint => (u, v) => {
    if (v === 0 || u % 8 === 0) return C.navy;
    if (v === 5) return C.cyan;
    if (v === 4 && u % 4 < 2) return C.white;
    return color;
  };
  pb.left(x, endX, endY, 1, 7, panels(C.blue));
  pb.right(endX, y, endY, 1, 7, panels(shade(C.blue, L.left)));

  // The hoist shares the corner post. Its boom reaches back over the plot.
  const mast = height + 6;
  pb.box(endX - 1, endY - 1, 6, 1, 1, mast - 6, C.sand, yellow, C.craneDark);
  pointLine(pb, endX - 0.5, endY - 0.5, mast, -2, 0, 0, yellow);
  pointLine(pb, endX - 2.5, endY - 0.5, mast - 3, 0, 0, 3, steel);
  pb.box(endX - 3, endY - 1, mast - 5, 1, 1, 2, C.white, C.orange, C.red);
  pb.point(endX - 0.5, endY - 0.5, mast + 1, C.orange);
}
