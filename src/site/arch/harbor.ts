import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass, soilSide } from '../draw-ground';
import { drawCrates, drawHut, drawLamp, drawPine, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { water, waterSide } from '../shapes';
import { K, type Traits } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.harbor.palette)({
  'ocean blue': coats('#41a6f6', '#3b5dc9', '#f4f4f4', '#29366f', '#94b0c2'),
  'carmine red': coats('#b13e53', '#ef7d57', '#ffcd75', '#333c57', '#f1efe8'),
  evergreen: coats('#38b764', '#257179', '#a7f070', '#f4f4f4', '#566c86'),
  'sunset orange': coats('#ef7d57', '#ffcd75', '#b13e53', '#257179', '#f1efe8'),
  'deep navy': coats('#29366f', '#3b5dc9', '#257179', '#94b0c2', '#ffcd75'),
  'harbor mix': coats('#b13e53', '#3b5dc9', '#38b764', '#ef7d57', '#ffcd75'),
  'arctic white': coats('#f4f4f4', '#94b0c2', '#41a6f6', '#566c86', '#257179'),
  'oxide rust': coats('#9e473b', '#c85a43', '#d99b4e', '#566c86', '#333c57'),
});

const HULLS = inOrder(CATALOG.harbor.ship)({
  red: hex('#9e3545'),
  black: hex('#262b38'),
  blue: hex('#29488a'),
  green: hex('#256853'),
  gray: hex('#566c86'),
});

const GANTRIES = inOrder(CATALOG.harbor.gantry)({
  red: hex('#c83e4d'),
  blue: hex('#2f62b5'),
  teal: hex('#257179'),
  orange: hex('#e0683c'),
  white: hex('#e8ecef'),
});

type WingKind = 'stack' | 'warehouse' | 'office';
const WING_ORDER: readonly WingKind[] = ['warehouse', 'office', 'stack'];

function wingKind(m: Pick<MassView, 'slot' | 'traits'>): WingKind {
  if (m.slot === 0) return 'stack';
  const shift = m.traits.pick(K.wingRoof, 3);
  return WING_ORDER[(m.slot - 1 + shift) % 3];
}

function paletteOf(t: Traits): readonly Color[] {
  return PALETTES[t.pick(K.palette, PALETTES.length)];
}

/** Splits a container row along x into 6- or 9-unit containers, staggered by floor. */
function containerSpan(w: number, floor: number, cellX: number, long40: boolean): { idx: number; u0: number; len: number } {
  const unit = long40 && w >= 9 ? 9 : 6;
  const shift = w >= 12 && floor % 2 === 1 ? 3 : 0;
  if (shift > 0 && cellX < shift) return { idx: 0, u0: 0, len: shift * 2 };
  const rel = cellX - shift;
  const body = w - shift;
  const idx = Math.floor(rel / unit);
  const start = shift + idx * unit;
  const rem = w - start;
  if (rem < 6 && idx > 0) {
    const prev = shift + (idx - 1) * unit;
    return { idx: idx - 1, u0: prev * 2, len: (w - prev) * 2 };
  }
  return { idx, u0: start * 2, len: Math.min(unit, body - idx * unit) * 2 };
}

function containerColor(seed: number, colors: readonly Color[], floor: number, row: number, spanIdx: number): Color {
  return colors[Math.floor(hash3(seed, floor * 37 + row * 11, spanIdx + 5) * colors.length)];
}

/** Paints the ribbed long wall of a shipping container at local pixel (lu, v) within width len. */
function paintContainerSide(base: Color, lu: number, v: number, len: number, light: number): Color {
  const corner = (lu <= 1 || lu >= len - 2) && (v === 0 || v === FH - 1);
  if (corner) return C.dusk;
  if (v === 0 || v === FH - 1 || lu === 0 || lu === len - 1) return shade(base, light * 0.82);
  if (v === 5 && lu >= 3 && lu <= 6 && len >= 12) return shade(C.white, light);
  return shade(base, light * (lu % 2 === 0 ? 1.04 : 0.88));
}

/** Paints the double-door end of a 3-unit (6px) container at local pixel (lu, v). */
function paintContainerEnd(base: Color, lu: number, v: number, light: number): Color {
  if ((lu === 0 || lu === 5) && (v === 0 || v === FH - 1)) return C.dusk;
  if (v === 0 || v === FH - 1 || lu === 0 || lu === 5) return shade(base, light * 0.8);
  if ((lu === 2 || lu === 3) && v >= 1 && v <= 6 && (lu === 2 || v === 3)) return shade(C.mist, light);
  return shade(base, light * 0.96);
}

/** Draws a solid box at fractional x/y coordinates using 0.25-unit points. */
function smoothBox(
  pb: PixelBuffer,
  x0: number,
  y0: number,
  z0: number,
  w: number,
  d: number,
  h: number,
  top: Color,
  left: (dx: number, dz: number) => Color,
  right: (dy: number, dz: number) => Color,
): void {
  for (let dx = 0; dx <= w; dx += 0.25) {
    for (let dy = 0; dy <= d; dy += 0.25) pb.point(x0 + dx, y0 + dy, z0 + h, top);
  }
  for (let dx = 0; dx <= w; dx += 0.25) {
    for (let dz = 0; dz < h; dz++) pb.point(x0 + dx, y0 + d, z0 + dz, left(dx, dz));
  }
  for (let dy = 0; dy <= d; dy += 0.25) {
    for (let dz = 0; dz < h; dz++) pb.point(x0 + w, y0 + dy, z0 + dz, right(dy, dz));
  }
}

/** Draws a slanted strut or stay cable between two 3D points. */
function strut(
  pb: PixelBuffer,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  c: Color,
): void {
  const steps = Math.max(4, Math.ceil(Math.max(Math.abs(x1 - x0) * 4, Math.abs(y1 - y0) * 4, Math.abs(z1 - z0))));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pb.point(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, c);
  }
}

/** Ship-to-shore gantry crane straddling the main stack and reaching out over the ship. */
function drawGantry(pb: PixelBuffer, s: Scene, main: MassView): void {
  const t = s.traits;
  const paint = GANTRIES[t.pick(K.roofColor, GANTRIES.length)];
  const topCol = shade(paint, 1.06);
  const leftCol = shade(paint, L.left);
  const rightCol = shade(paint, L.right);
  const dark = shade(paint, 0.58);
  const twinMast = t.pick(K.roof, 2) === 0;

  const gx0 = Math.max(2, Math.floor(s.tw / 2) - 2);
  const gx1 = gx0 + 4;
  const gy0 = -2;
  const gy1 = s.built.y1 + 1;
  const boomY0 = -5;
  const boomY1 = s.built.y1 + 7;

  const topZ = Math.max(FH, Math.ceil(main.built) * FH);
  const boomZ = topZ + 12;
  const apexZ = boomZ + 12;
  const midZ = Math.min(boomZ - 4, topZ + 4);

  // Rail sleepers and wheeled bogie trucks at ground level.
  for (const gx of [gx0, gx1]) {
    for (const gy of [gy0, gy1]) {
      pb.box(gx, gy - 1, 0, 1, 3, 2, C.dusk, shade(C.dusk, L.left), C.ink);
      pb.box(gx, gy, 2, 1, 1, boomZ - 2, topCol, leftCol, rightCol);
    }
    // Twin boom girders and cross-ties.
    pb.box(gx, boomY0, boomZ, 1, boomY1 - boomY0, 2, topCol, leftCol, rightCol);
    // Tall A-frame mast above the waterside legs.
    pb.box(gx, gy1, boomZ + 2, 1, 1, apexZ - boomZ - 2, topCol, leftCol, rightCol);
    if (twinMast) {
      strut(pb, gx + 0.5, gy1 - 3, boomZ + 2, gx + 0.5, gy1 + 0.5, apexZ, dark);
    }
    strut(pb, gx + 0.5, gy1 + 0.5, apexZ, gx + 0.5, boomY1 - 0.5, boomZ + 2, C.dusk);
    strut(pb, gx + 0.5, gy1 + 0.5, apexZ, gx + 0.5, boomY0 + 0.5, boomZ + 2, C.dusk);
  }

  // Portal cross-beams and machinery house.
  pb.box(gx0, gy0, midZ, gx1 - gx0 + 1, 1, 1, topCol, leftCol, rightCol);
  pb.box(gx0, gy1, midZ, gx1 - gx0 + 1, 1, 1, topCol, leftCol, rightCol);
  pb.box(gx0, gy1, apexZ - 1, gx1 - gx0 + 1, 1, 1, topCol, leftCol, rightCol);
  pb.box(gx0 + 1, gy1 - 2, boomZ + 2, 3, 2, 4, C.white, shade(C.white, L.left), shade(C.white, L.right));
  for (let y = boomY0 + 1; y < boomY1; y += 3) {
    pb.box(gx0 + 1, y, boomZ + 1, 3, 1, 1, dark, dark, shade(dark, 0.8));
  }
  pb.point(gx0, gy1, apexZ + 1, s.active ? C.red : C.dusk);
  pb.point(gx1, gy1, apexZ + 1, s.active ? C.red : C.dusk);

  // Moving trolley, hoist cables, and suspended container.
  const stackY = Math.max(2, Math.floor(s.tw / 2));
  const shipY = s.built.y1 + 4.5;
  const phase = s.active ? 0.5 - 0.5 * Math.cos(s.time * 0.9) : 0;
  const ty = s.active ? stackY + (shipY - stackY) * phase : gy1 - 1;
  const drop = s.active ? 4 + Math.round(3 * phase * phase) : 3;

  smoothBox(
    pb,
    gx0 + 1,
    ty,
    boomZ - 1,
    3,
    2,
    3,
    C.dusk,
    () => shade(C.slate, L.left),
    () => shade(C.slate, L.right),
  );
  // Operator cab under the trolley.
  smoothBox(pb, gx0 + 1.5, ty + 0.5, boomZ - 3, 2, 1, 2, C.slate, () => C.sand, () => shade(C.sand, 0.8));

  const spreadZ = boomZ - 1 - drop;
  for (const cx of [gx0 + 1.25, gx0 + 3.75]) {
    for (const cy of [ty + 0.25, ty + 1.75]) {
      for (let z = spreadZ + 1; z < boomZ - 1; z++) pb.point(cx, cy, z, C.ink);
    }
  }
  smoothBox(pb, gx0 + 1, ty, spreadZ, 3, 2, 1, C.crane, () => shade(C.crane, L.left), () => shade(C.crane, L.right));

  if (s.active) {
    const colors = paletteOf(t);
    const cargo = colors[Math.floor(s.time * 0.14) % colors.length];
    smoothBox(
      pb,
      gx0 + 1,
      ty,
      spreadZ - 5,
      3,
      2,
      5,
      shade(cargo, 1.02),
      (dx, dz) => (dz === 0 || dz === 4 ? shade(cargo, L.left * 0.8) : shade(cargo, L.left * (Math.floor(dx * 4) % 2 === 0 ? 1.04 : 0.88))),
      (dy, dz) => (dz === 0 || dz === 4 ? shade(cargo, L.right * 0.8) : Math.abs(dy - 1) < 0.2 ? C.mist : shade(cargo, L.right)),
    );
  }
}

/** Container ship moored along the quay in the front water channel. */
function drawShip(pb: PixelBuffer, s: Scene, seed: number): void {
  const b = s.bounds;
  const t = s.traits;
  const hull = HULLS[t.pick(K.accent, HULLS.length)];
  const colors = paletteOf(t);
  const qy = s.built.y1 + 3;
  const sy0 = qy + 1;
  const sx0 = Math.min(b.x1 - 10, Math.max(7, s.pile.x + 6));
  const sx1 = b.x1 - 2;
  const sw = sx1 - sx0;
  if (sw < 8) return;

  const hullTop = shade(hull, 0.9);
  const hullLeft = (u: number, v: number): Color => {
    if (v === 0) return shade(C.red, L.left * 0.85);
    if (v === 3) return C.dusk;
    if (v === 2 && u % 6 === 3) return shade(C.white, L.left);
    return shade(hull, L.left);
  };
  const hullRight = (_u: number, v: number): Color => (v === 0 ? shade(C.red, L.right * 0.85) : v === 3 ? C.dusk : shade(hull, L.right));

  // Main hull and pointed bow.
  pb.box(sx0, sy0, 0, sw - 2, 4, 4, C.slate, hullLeft, hullRight);
  pb.box(sx1 - 2, sy0 + 1, 0, 2, 2, 5, hullTop, hullLeft, hullRight);
  pb.point(sx1, sy0 + 1, 4, C.dusk);
  pb.point(sx1, sy0 + 2, 4, C.dusk);
  pb.point(sx1 - 1, sy0 + 1, 6, s.active ? C.lime : C.mist);

  // Aft bridge house, funnel, and navigation lights.
  const lit = s.active ? C.sand : C.navy;
  pb.box(
    sx0 + 1,
    sy0,
    4,
    2,
    4,
    7,
    C.white,
    (u, v) => (v === 5 && u >= 1 && u <= 2 ? lit : v === 2 && u === 1 ? lit : shade(C.white, L.left)),
    (u, v) => (v === 5 && u >= 1 && u <= 6 ? lit : shade(C.white, L.right)),
  );
  // Bridge wings and funnel.
  pb.box(sx0 + 1, sy0, 9, 2, 4, 1, C.white, shade(C.white, L.left), shade(C.white, L.right));
  pb.box(sx0 + 1, sy0 + 1, 11, 1, 2, 3, C.dusk, shade(hull, L.left), shade(hull, L.right));
  pb.point(sx0 + 2, sy0 + 2, 12, C.dusk);
  pb.point(sx0 + 2, sy0 + 2, 13, s.active ? C.sand : C.mist);

  // Containers stacked on the ship's deck.
  const holdStart = sx0 + 4;
  const holdEnd = sx1 - 3;
  const gapX = Math.max(holdStart, Math.min(holdEnd - 3, Math.floor(s.tw / 2)));
  let slotIdx = 0;
  for (let x = holdStart; x + 3 <= holdEnd; x += 3) {
    slotIdx++;
    // Leave a hatch open beneath the gantry boom while loading.
    if (s.active && Math.abs(x - gapX) <= 1) continue;
    const tiers = hash3(seed, slotIdx, 19) < 0.55 ? 2 : 1;
    for (let tier = 0; tier < tiers; tier++) {
      for (let row = 0; row < 2; row++) {
        const c = containerColor(seed + 71, colors, tier, row, slotIdx);
        pb.box(
          x,
          sy0 + row * 2,
          4 + tier * 4,
          3,
          2,
          4,
          shade(c, 1.02),
          (u, v) => (v === 0 || v === 3 ? shade(c, L.left * 0.82) : shade(c, L.left * (u % 2 === 0 ? 1.04 : 0.88))),
          (u, v) => (v === 0 || v === 3 ? shade(c, L.right * 0.82) : u === 2 ? C.mist : shade(c, L.right)),
        );
      }
    }
  }
}

export const harbor: Archetype = {
  id: 'harbor',
  label: 'Container port',
  palettes: PALETTES,
  cap: [6, 2],
  clearance: () => 34,

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const kind = wingKind(m);
    const width = 2 * (face === 0 ? m.w : m.d);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);

    if (kind === 'warehouse') {
      const wall = shade(m.wall, light);
      const rib = shade(m.wall, light * 0.86);
      const gate = shade(C.slate, light);
      const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
      return (u, v) => {
        if (Math.abs(u - door) <= 2 && v <= 5) return v === 5 ? C.dusk : shade(C.teal, light);
        const bay = Math.abs(u + 0.5 - width / 2) < Math.min(7, width / 2 - 3);
        if (bay && floor === 0 && v <= 6) {
          if (v === 6) return C.dusk;
          if (m.active && v <= 2) return lit;
          return v % 2 === 0 ? shade(gate, 0.84) : gate;
        }
        if (v === 6 && u % 4 >= 1 && u % 4 <= 2) return m.active ? lit : C.navy;
        return u % 2 === 0 ? rib : wall;
      };
    }

    if (kind === 'office') {
      const plaster = shade(C.white, light);
      const plinth = shade(C.slate, light);
      const trim = shade(C.mist, light);
      const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
      const strip = t.pick(K.window, 2) === 0;
      return (u, v) => {
        if (Math.abs(u - door) <= 2 && v <= 5) return v === 5 ? C.dusk : shade(C.blue, light);
        if (floor === 0 && v === 0) return plinth;
        if (v === FH - 1) return trim;
        if (u >= 2 && u < width - 2 && v >= 3 && v <= 5) {
          if (!strip && u % 4 === 0) return plaster;
          if (u % 4 === 0) return C.dusk;
          const on = hash3(m.seed, floor * 41 + ((u / 4) | 0), face) < (m.active ? 0.82 : 0.25);
          return on ? lit : C.navy;
        }
        return plaster;
      };
    }

    // Shipping container stack: ribbed long walls on left, double-door ends on right.
    const colors = paletteOf(t);
    const long40 = t.pick(K.window, 3) !== 0;
    const rows = Math.max(1, Math.floor(m.d / 3));
    return (u, v) => {
      if (face === 0) {
        const span = containerSpan(m.w, floor, u >> 1, long40);
        const base = containerColor(m.seed, colors, floor, rows - 1, span.idx);
        return paintContainerSide(base, u - span.u0, v, span.len, light);
      }
      const rowFromFront = Math.min(rows - 1, Math.floor(u / 6));
      const row = rows - 1 - rowFromFront;
      const endSpan = containerSpan(m.w, floor, m.w - 1, long40);
      const base = containerColor(m.seed, colors, floor, row, endSpan.idx);
      return paintContainerEnd(base, u % 6, v, light);
    };
  },

  roof(pb, m, z) {
    const t = m.traits;
    const kind = wingKind(m);

    if (kind === 'warehouse') {
      const half = m.w / 2;
      for (let i = 0; i < m.w; i++) {
        const off = Math.abs(i + 0.5 - half) / half;
        const h = 1 + Math.round(3 * (1 - off));
        const ridge = off < 0.25;
        pb.box(
          m.x + i,
          m.y,
          z,
          1,
          m.d,
          h,
          (_x, y) => (ridge && (y - m.y) % 3 === 1 ? (m.active ? C.sand : C.sky) : shade(m.wall, 1.04 - off * 0.1)),
          shade(m.wall, L.left),
          shade(m.wall, L.right),
        );
      }
      return;
    }

    if (kind === 'office') {
      pb.box(m.x, m.y, z, m.w, m.d, 1, C.mist, shade(C.slate, L.left), shade(C.slate, L.right));
      // Harbor control booth on the office roof.
      const bw = Math.min(3, m.w - 2);
      const bd = Math.min(3, m.d - 2);
      const bx = m.x + Math.floor((m.w - bw) / 2);
      const by = m.y + Math.floor((m.d - bd) / 2);
      const glass = (light: number) => (u: number, v: number): Color =>
        v >= 2 && v <= 3 && u > 0 && u < bw * 2 - 1 ? (m.active ? C.sand : C.navy) : shade(C.white, light);
      pb.box(bx, by, z + 1, bw, bd, 5, C.slate, glass(L.left), glass(L.right));
      for (let k = 0; k < 4; k++) pb.point(bx + 1, by + 1, z + 6 + k, C.dusk);
      pb.point(bx + 1, by + 1, z + 10, m.blink ? C.red : C.mist);
      return;
    }

    // Corrugated container tops matching the top floor's container colors.
    const colors = paletteOf(t);
    const long40 = t.pick(K.window, 3) !== 0;
    const floor = Math.max(0, Math.round(m.built) - 1);
    pb.top(m.x, m.x + m.w, m.y, m.y + m.d, z, (x, y) => {
      const cx = x - m.x;
      const cy = y - m.y;
      const row = Math.floor(cy / 3);
      const span = containerSpan(m.w, floor, cx, long40);
      const base = containerColor(m.seed, colors, floor, row, span.idx);
      const end = cx === (span.u0 >> 1) || cx === ((span.u0 + span.len) >> 1) - 1;
      if (end && (cy % 3 === 0 || cy % 3 === 2)) return C.dusk;
      if (end || cy % 3 === 0 || cy % 3 === 2) return shade(base, 0.9);
      return shade(base, cx % 2 === 0 ? 1.04 : 0.94);
    });
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    const qy = s.built.y1 + 3;
    const asphalt = s.traits.pick(K.trim, 2) === 1;
    const yardBase = asphalt ? C.slate : C.concrete;
    const sea = (x: number, y: number): Color => water(x, y, s.time);

    drawGround(
      pb,
      b,
      pads,
      {
        border: (x, y, h) => (y >= qy ? sea(x, y) : grass(x, y, h)),
        yard: (x, y, h) => {
          if (y >= qy) return sea(x, y);
          if (y === qy - 1) return x % 3 === 0 ? C.dusk : C.crane;
          if (y >= s.built.y1) return h < 0.15 ? shade(C.concrete, 0.93) : C.concrete;
          if (x % 4 === 0 || y % 4 === 0) return shade(yardBase, 0.9);
          return h < 0.12 ? shade(yardBase, 0.94) : yardBase;
        },
        side: (light, face) => {
          if (face === 0) return waterSide(light);
          const waterCols = 2 * (b.y1 - qy);
          const waterPaint = waterSide(light);
          const landPaint = soilSide(light);
          return (u, v) => (u < waterCols ? waterPaint(u, v) : landPaint(u, v));
        },
      },
      null,
    );

    // Dark quay wall face dropping into the harbor water.
    pb.left(b.x0, b.x1, qy, 0, 1, (u) => (u % 8 === 0 ? C.ink : C.dusk));
  },

  workGround(s, _x, y) {
    return y < s.built.y1 + 2;
  },

  deliveryStrip(s) {
    // The ship and gantry occupy the dock beside the crane's pickup pile.
    return { x: s.bounds.x1 - 8, y: Math.max(s.bounds.y0 + 2, s.hut.y - 19) };
  },

  props(pb, s) {
    const b = s.bounds;
    const t = s.traits;
    const qy = s.built.y1 + 3;

    // Timber pier platform supporting the crane material pile at the quay edge.
    pb.box(
      s.pile.x - 1,
      s.pile.y - 1,
      0,
      7,
      5,
      1,
      (x, y) => shade(C.soil, (x + y) % 2 === 0 ? 1.12 : 0.96),
      shade(C.soilDark, L.left),
      shade(C.soilDark, L.right),
    );
    drawCrates(pb, s.pile.x, s.pile.y);

    drawHut(pb, s.hut.x, s.hut.y, [C.sky, C.orange, C.white][t.pick(K.hut, 3)]);
    // An empty project has a quay, but nothing to load yet.
    const main = s.masses.find((m) => m.slot === 0);
    if (main !== undefined) {
      drawShip(pb, s, main.seed);
      drawGantry(pb, s, main);
    }

    // Coastal trees and quay floodlights along the landward edge.
    const plant = t.chance(K.trees, 0.4) ? drawPine : drawTree;
    const landSpots: [number, number][] = [
      [b.x1 - 4, b.y0 + 2],
      [b.x1 - 4, s.hut.y - 5],
      [b.x1 - 4, s.hut.y + 8],
    ];
    landSpots.forEach(([x, y], i) => {
      if (y + 3 < qy && t.unit(K.trees, i) < 0.65) plant(pb, x, y);
    });
    drawLamp(pb, b.x1 - 3, qy - 2, s.active);
    if (t.chance(K.extras, 0.7)) drawLamp(pb, Math.max(b.x0 + 1, s.pile.x - 2), qy - 2, s.active);
  },
};
