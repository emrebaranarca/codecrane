import { type PixelBuffer, SKIP, shade } from '../engine/pixels';
import { type Archetype, type FacePaint, type MassView, type Scene, FH } from './archetype';
import { ANNEX_ROOF_HEIGHT, drawAnnexRoof } from './annex-roof';
import { type Rect, soilSide, SOIL } from './draw-ground';
import { drawBush, drawLamp, drawTree } from './draw-props';
import { drawMass } from './draw-mass';
import { annexCount } from './model';
import { C, L } from './palette';
import { K } from './traits';

const BAY = 8;
const MAX_SPAN = (264 - 6) / 2;
const DISTRICT_FLOORS = 5;

interface Lot {
  x: number;
  y: number;
  side: boolean;
  depth: number;
  /** Distance from the landmark. Keep the outer foreground blocks lowest. */
  outer: boolean;
}

export function settlementPlan(b: Rect, growth: number, row: boolean) {
  const room = Math.max(0, MAX_SPAN - (b.x1 - b.x0 + b.y1 - b.y0));
  const wanted = Math.floor(growth * 18);
  const side = row ? 0 : Math.min(room, 8, wanted);
  const front = Math.min(room - side, wanted, row ? 8 : 17);
  const bounds = { ...b, x1: b.x1 + side, y1: b.y1 + front };
  const bands: Lot[][] = [];
  const lane = (from: number, to: number, fixed: number, depth: number, side: boolean, outer: boolean): void => {
    if (depth < 3) return;
    const lots: Lot[] = [];
    for (let at = from; at + BAY <= to; at += BAY) {
      lots.push(side ? { x: fixed, y: at, side, depth, outer } : { x: at, y: fixed, side, depth, outer });
    }
    bands.push(lots.map((_, i) => lots[i % 2 === 0 ? i / 2 : lots.length - (i + 1) / 2]));
  };
  lane(b.x0 + 2, b.x1, b.y1 + (row ? 2 : 1), Math.min(6, front - (row ? 3 : 2)), false, false);
  lane(b.y0 + 5, b.y1, b.x1 + 2, side - 3, true, false);
  if (row && front >= 7) {
    lane(b.x0 + 2, b.x1, b.y1 - 3, 3, false, true);
  } else if (!row && front >= 13) {
    lane(b.x0 + 5, bounds.x1 - 1, b.y1 + 9, front - 10, false, true);
  }
  const sites: Lot[] = [];
  for (let i = 0; bands.some((band) => i < band.length); i++) {
    for (const band of bands) if (band[i]) sites.push(band[i]);
  }
  return { bounds, sites, front, side, quay: row && front >= 7 };
}

function glazing(m: MassView, floor: number, face: 0 | 1, paint: FacePaint): FacePaint {
  const width = 2 * (face === 0 ? m.w : m.d);
  const light = face === 0 ? L.left : L.right;
  const glass = shade(m.active ? C.sand : C.sky, light * 0.83);
  let hasWindows = false;
  // Keep the original brickwork, cladding or glass. Add windows to blank or mostly open bays.
  for (let u = 1; u < width - 1 && !hasWindows; u++) {
    const sill = paint(u, 1);
    const pane = paint(u, 4);
    hasWindows = pane !== SKIP && pane !== sill && pane === paint(u, 3) && pane === paint(u + 1, 4);
  }
  return (u, v) => {
    const color = paint(u, v);
    if (color === SKIP) return shade(glass, (u + v) % 5 === 0 ? 1.25 : 0.82);
    if (hasWindows || u === width - 1) return color;
    if (floor === 0 && face === 0 && Math.abs(u - m.door) <= 1 && v <= 4) return shade(C.navy, light);
    if (u % 6 >= 2 && u % 6 <= 4 && v >= 2 && v <= 5) return v === 2 ? shade(m.wall, 1.2) : glass;
    return color;
  };
}

function fence(pb: PixelBuffer, x: number, y: number, alongY: boolean, length: number): void {
  for (let k = 0; k < length; k++) {
    const a = x + (alongY ? 0 : k);
    const b = y + (alongY ? k : 0);
    pb.point(a, b, 3, C.dirt);
    pb.point(a, b, 1, C.soil);
    if (k % 2 === 0) pb.point(a, b, 2, C.dirtDark);
  }
}

export interface AnnexScaffold {
  x: number;
  y: number;
  w: number;
  d: number;
  z: number;
  progress: number;
  wall: number;
}

export function drawSettlement(
  pb: PixelBuffer, s: Scene, arch: Archetype, growth: number,
  plan: ReturnType<typeof settlementPlan>, walls: readonly number[], from: number, goal: number,
): AnnexScaffold | null {
  const b = s.bounds;
  const { bounds: outer, front, side, sites, quay } = plan;
  const road = shade(C.slate, 1.16);
  const lawn = shade(C.green, 0.85);
  const paved = shade(C.concrete, 0.91);
  const grassEdge = shade(lawn, 1.14);
  const walk = growth < 1 ? C.dirt : road;
  const yard = (x: number, y: number): number => {
    const along = y < b.y1 && !quay;
    const cross = along ? x - b.x1 : y - b.y1;
    const at = along ? y - b.y0 : x - b.x0;
    const avenue = cross === 0 || (!along && !quay && (cross === 7 || cross === 8));
    if (avenue) return growth >= 1 && cross === 8 && at % 5 < 2 ? C.mist : walk;
    if (quay) return cross === -3 || cross === 1 || y === outer.y1 - 1 ? C.mist : paved;
    if (at % BAY === 1) return growth < 1 ? C.dirt : C.concrete;
    if (growth < 2 || x === outer.x1 - 1 || y === outer.y1 - 1) {
      return at % BAY === 0 ? grassEdge : lawn;
    }
    return paved;
  };
  if (side > 0) pb.top(b.x1, outer.x1, b.y0, b.y1, 0, yard);
  if (front > 0) pb.top(b.x0, outer.x1, b.y1 - (quay ? 3 : 0), outer.y1, 0, yard);
  if (front > 0) pb.left(b.x0, outer.x1, outer.y1, -SOIL, 0, soilSide(L.left + 0.08));
  else pb.left(b.x1, outer.x1, b.y1, -SOIL, 0, soilSide(L.left + 0.08));
  pb.right(outer.x1, side > 0 ? b.y0 : b.y1, outer.y1, -SOIL, 0, soilSide(L.right + 0.08));

  const annex: Archetype = {
    ...arch,
    facade: (m, floor, face) => arch.annex?.facade?.(m, floor, face) ?? glazing(m, floor, face, arch.facade(m, floor, face)),
    roof: (pb, m, z) => drawAnnexRoof(pb, arch, m, z),
    inset: undefined, shape: undefined, trim: undefined,
  };
  const landmark = s.masses[0];
  const landmarkFloors = landmark ? landmark.target + Math.min(2, arch.clearance(landmark.target) / FH / 2) : 1;
  const count = sites.length;
  const t = s.traits;
  let scaffold: AnnexScaffold | null = null;
  const occupied = annexCount(goal, count);
  const rising = occupied < count;
  sites.forEach(({ x, y, side, depth, outer }, i) => {
    const offset = 50 + i;
    const seed = t.seed ^ Math.imul(offset, 7919);
    const style = t.unit(K.trim, offset);
    const area = t.unit(K.wingRoof, offset);
    const limit = Math.min(DISTRICT_FLOORS, Math.max(2, Math.ceil(landmarkFloors * (outer ? 0.31 : 0.47))));
    const high = Math.min(limit, outer ? 2 + Math.floor(style * 2) : 3 + Math.floor(style * 3), quay ? 4 : 5);
    const height = (scale: number): number => {
      const completion = Math.min(1, Math.max(0, annexCount(scale, count) - i));
      const rise = Math.min(2, Math.max(0, scale - 1) * 2.9) * (0.21 + style) * (outer ? 0.65 : 1);
      const district = Math.max(0, scale - 1.9) * (1.25 + style * 2);
      return completion * Math.min(high, 1 + rise + district);
    };
    const start = height(from);
    const end = height(goal);
    const first = Math.floor(start);
    const last = Math.floor(end);
    const built = first === last ? last : first + (last - first) * (height(growth) - start) / (end - start);
    const lotOpen = annexCount(growth, count) > i;
    const long = Math.min(6, 4 + Math.floor(growth * area * 2));
    const cross = Math.min(depth, 4 + Math.floor(growth * (1 - style)));
    const w = side ? cross : long;
    const d = side ? long : cross;
    const park = i >= 4 && i % 8 === t.pick(K.trees, 4) + 4;
    if (park && growth >= 0.35) {
      pb.top(x, x + w, y, y + d, 0, lawn);
      drawTree(pb, x + ((w - 3) >> 1), y + ((d - 3) >> 1));
      if (w >= 5) drawBush(pb, x + w - 2, y);
      fence(pb, side ? x + w : x, side ? y : y + d, side, long);
      drawLamp(pb, side ? x + 1 : x + 7, side ? y + 7 : y + 1, true);
      return;
    }
    if (built > 0) {
      pb.top(x - 1, x + w + 1, y, y + d, 0, paved);
      const m: MassView = {
        x, y, w, d, built, target: Math.ceil(built), slot: 1 + i % 4,
        seed, wall: walls[(i + 1) % walls.length],
        door: w, cracks: null, lightTick: Math.floor(s.time / 4), blink: s.time % 1.2 < 0.6,
        time: s.time, active: s.active, traits: t,
      };
      drawMass(pb, m, annex);
    }
    const progress = rising ? occupied - i : end - last;
    const candidate = (rising ? i === Math.floor(occupied) : progress > 0) && (!scaffold || progress > scaffold.progress);
    // A floor already underway uses the usual construction animation.
    if (candidate && Math.abs(built - last) < 1e-4) {
      scaffold = {
        x, y, w, d,
        z: last * FH, progress, wall: walls[(i + 1) % walls.length],
      };
    }
    if (lotOpen) {
      const px = side ? x + 1 : x + 7;
      const py = side ? y + 7 : y + 1;
      drawLamp(pb, px, py, s.active || (i % 3 === 0));
      if (!quay && growth < 1.5) fence(pb, side ? x + cross : x, side ? y : y + cross, side, long);
    } else if (!quay && growth > 0.35 && t.unit(K.trees, offset) < (growth < 1 ? 0.3 : 0.55)) {
      // Spare lots work as pocket gardens before the next wave of construction.
      drawTree(pb, x + 1, y);
    }
  });
  return scaffold;
}

export const settlementClearance = DISTRICT_FLOORS * FH + ANNEX_ROOF_HEIGHT;
