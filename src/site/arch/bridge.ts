import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass, soilSide } from '../draw-ground';
import { drawBush, drawCrates, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { masonry, pyramid, water, waterSide } from '../shapes';
import { K } from '../traits';

const paints = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.bridge.palette)({
  'international orange': paints('#d0503a', '#c94a35', '#d75640', '#c34530', '#d34d38'),
  'steel gray': paints('#8d99a8', '#8692a1', '#94a0af', '#7f8b9a', '#8a96a5'),
  white: paints('#eceae4', '#e5e3dd', '#f2f0ea', '#dedcd6', '#e9e7e1'),
  'sea green': paints('#5f9f8c', '#589884', '#66a693', '#51917d', '#5c9c88'),
  stone: paints('#b9b09c', '#b1a894', '#c1b8a4', '#a9a08c', '#b6ad99'),
  navy: paints('#3d528a', '#384c83', '#425891', '#33467b', '#3b4f86'),
  brick: paints('#aa5f48', '#a35842', '#b1664f', '#9c523b', '#a75c45'),
  black: paints('#444957', '#3f4451', '#4a4f5e', '#393e4a', '#424754'),
});
/** Which palettes are built of blocks and which of steel. */
const LAID = [false, false, false, false, true, false, true, false];
const CABLES = inOrder(CATALOG.bridge.cables)<Color | null>({
  matching: null,
  white: C.white,
  steel: C.mist,
  red: hex('#c8434b'),
  gold: hex('#e0b03c'),
});
const CARS = [C.red, C.sky, C.sand, C.white, C.lime, C.orange];

/** Height of the underside of the road, its thickness, and where it lies between the legs. */
const DECK = 12;
const THICK = 3;
const ROAD0 = 2;
const ROAD1 = 8;
/** Pixels of a leg on the open face of a tower. */
const LEG = 4;
/** Length of the bank at either end. */
const BANK = 6;

const standing = (m: MassView): boolean => Math.abs(m.built - m.target) < 1e-3;
const middle = (m: MassView): number => m.x + m.w / 2;

/** The stretch of road each tower holds up, from left to right. It reaches out as the tower rises past it. */
function spans(s: Scene): { m: MassView; x0: number; x1: number; from: number; to: number }[] {
  const row = [...s.masses].sort((a, b) => a.x - b.x);
  return row.map((m, i) => {
    const x0 = i === 0 ? s.bounds.x0 : Math.round((middle(row[i - 1]) + middle(m)) / 2);
    const x1 = i === row.length - 1 ? s.bounds.x1 : Math.round((middle(m) + middle(row[i + 1])) / 2);
    const out = Math.max(0, Math.min(1, m.built - 2));
    return {
      m,
      x0,
      x1,
      from: Math.round(middle(m) + (x0 - middle(m)) * out),
      to: Math.round(middle(m) + (x1 - middle(m)) * out),
    };
  });
}

/** A taut line between two points of one vertical plane. */
function line(pb: PixelBuffer, y: number, xa: number, za: number, xb: number, zb: number, color: Color): void {
  const steps = Math.ceil(2 * Math.max(2 * Math.abs(xb - xa), Math.abs(zb - za)));
  for (let i = 0; i <= steps; i++) {
    const k = i / Math.max(1, steps);
    pb.point(xa + (xb - xa) * k, y, za + (zb - za) * k, color);
  }
}

/** A bridge: towers in a river, a road through them, and traffic that thickens while work is going on. */
export const bridge: Archetype = {
  id: 'bridge',
  label: 'Bridge',
  palettes: PALETTES,
  row: 'towers',
  cap: [9, 9],
  clearance: () => 22,

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const base = shade(m.wall, light);
    const seam = shade(m.wall, light * 0.82);
    const laid = LAID[t.pick(K.palette, PALETTES.length)];
    const block = masonry(m.seed, base, shade(m.wall, light * 0.92), seam, 4, 4);
    const skin = laid ? block : (u: number, v: number): Color => (v === 0 || (u === 0 && face === 0) ? seam : base);
    const pier = shade(C.concrete, light);
    const top = floor === Math.max(1, Math.round(m.target)) - 1;
    const braced = t.chance(K.trim, 0.5);

    return (u, v) => {
      if (floor === 0 && v < 4) return face === 0 || u < LEG || u >= 2 * m.d - LEG ? pier : SKIP;
      if (face === 0) return skin(u, v);
      const inner = u - LEG;
      const gap = 2 * m.d - 2 * LEG;
      if (inner < 0 || inner >= gap) return skin(u, v);
      // Beams tie the legs together: at the top, and every third floor over the road.
      if (top && v >= 4) return skin(u, v);
      if (floor >= 4 && floor % 3 === 1) {
        if (v >= 5) return skin(u, v);
        // Cross bracing below the beam.
        const slope = Math.round((inner * 5) / gap);
        if (braced && (v === slope || v === 4 - slope)) return seam;
      }
      return SKIP;
    };
  },

  trim(pb, m, _floor, z) {
    // The inner side of the far leg shows through the opening.
    pb.left(m.x, m.x + m.w, m.y + LEG / 2, z, z + FH, shade(m.wall, L.left * 0.8));
  },

  roof(pb, m, z) {
    const cap = shade(m.wall, 1.12);
    const { x, y, w, d } = m;
    for (const at of [y, y + d - 2]) {
      pb.box(x, at, z, w, 2, 2, cap, shade(cap, L.left), shade(cap, L.right));
    }
    pb.top(x, x + w, y + 2, y + d - 2, z, shade(m.wall, 1));
    // A light for ships and aircraft.
    pb.point(x + w / 2, y + d - 1, z + 3, m.blink ? C.red : C.dusk);
    pb.point(x + w / 2, y + d - 1, z + 2, C.dusk);
  },

  annex: {
    roof(pb, m, z) {
      const roof = shade(m.wall, 0.75);
      const rim = shade(m.wall, 1.18);
      pb.box(m.x, m.y, z, m.w, m.d, 1, rim, shade(rim, L.left), shade(rim, L.right));
      pyramid(pb, m.x, m.y, z + 1, m.w, m.d, roof, 2);
    },
  },

  workGround(s, x, y) {
    return (x < s.bounds.x0 + BANK || x >= s.bounds.x1 - BANK) && (y < ROAD0 - 1 || y >= ROAD1 + 1);
  },

  deliveryStrip(s) {
    const x1 = s.bounds.x1;
    const y = ROAD1 + 2;
    return {
      x: x1 - 16, y, horizontal: true,
      truck: { x: x1 - BANK, y: y + 8 },
      quay: { x0: x1 - 18, y0: y - 1, x1, y1: y + 12 },
    };
  },

  ground(pb, s) {
    const b = s.bounds;
    const bank = (x: number): boolean => x < b.x0 + BANK || x >= b.x1 - BANK;
    const land = (x: number, y: number, h: number): Color =>
      x === b.x0 + BANK - 1 || x === b.x1 - BANK ? (h < 0.5 ? C.dirt : C.dirtDark) : grass(x, y, h);
    const cell = (x: number, y: number, h: number): Color => (bank(x) ? land(x, y, h) : water(x, y, s.time));
    drawGround(pb, b, [], {
      border: cell,
      yard: cell,
      side: (light, face) => {
        const soil = soilSide(light);
        const wet = waterSide(light);
        return (u, v) => (face === 1 || bank(b.x0 + (u >> 1)) ? soil(u, v) : wet(u, v));
      },
    });
  },

  props(pb, s) {
    const b = s.bounds;
    const t = s.traits;
    const row = spans(s);
    const paint = row.length > 0 ? row[0].m.wall : C.mist;
    const stone = C.concrete;

    // The road comes ashore on an abutment at either end.
    const blocks = (light: number) => masonry(3, shade(stone, light), shade(stone, light * 0.92), shade(stone, light * 0.76));
    for (const x of [b.x0, b.x1 - 5]) {
      pb.box(x, ROAD0 - 1, 0, 5, ROAD1 - ROAD0 + 2, DECK, stone, blocks(L.left), blocks(L.right));
      pb.box(x, ROAD0, DECK, 5, ROAD1 - ROAD0, THICK, roadTop, shade(stone, L.left), shade(stone, L.right));
    }

    for (const { m, from, to } of row) {
      if (to <= from) continue;
      const truss = (u: number, v: number): Color => shade(m.wall, v === 1 && u % 4 < 2 ? L.left * 0.6 : L.left);
      pb.box(from, ROAD0, DECK, to - from, ROAD1 - ROAD0, THICK, roadTop, truss, shade(m.wall, L.right));
    }

    cables(pb, s, row, CABLES[t.pick(K.accent, CABLES.length)] ?? shade(paint, 0.9), t.chance(K.window, 0.45));
    if (row.length > 0 && row.every((r) => r.m.built >= 3)) traffic(pb, s);

    // Greenery on the banks, a barge under the crane, and a sail on the river.
    const spots: [number, number][] = [[b.x0, b.y1 - 5], [b.x1 - 4, b.y1 - 5], [b.x0, b.y0 + 2], [b.x1 - 4, b.y0 + 3]];
    spots.forEach(([x, y], i) => {
      if (s.settlementQuay && i < 2) return;
      const roll = t.unit(K.trees, i);
      if (roll < 0.65) drawTree(pb, x, y);
      else if (roll < 0.85) drawBush(pb, x + 1, y + 1);
    });
    pb.box(s.pile.x - 1, s.pile.y - 1, 0, 7, 5, 1, shade(C.soil, 1.2), shade(C.soilDark, L.left), shade(C.soilDark, L.right));
    drawCrates(pb, s.pile.x, s.pile.y);
    if (t.chance(K.extras, 0.75)) sailboat(pb, b.x1 - BANK - 5, b.y1 - (s.settlementQuay ? 8 : 6), [C.white, C.sand, C.red][t.pick(K.snow, 3)]);
  },
};

/** The road from above: a parapet along each edge and a dashed line down the middle. */
function roadTop(x: number, y: number): Color {
  if (y === ROAD0 || y === ROAD1 - 1) return C.concrete;
  return y === 5 && (x & 3) < 2 ? C.white : C.slate;
}

/**
 * The cables, in two planes either side of the road. Hung from tower to tower
 * with hangers down to the road, or stayed: straight from each tower.
 */
function cables(pb: PixelBuffer, s: Scene, row: ReturnType<typeof spans>, color: Color, stayed: boolean): void {
  const road = DECK + THICK;
  const thin = shade(color, 0.85);
  const peak = (m: MassView): number => m.target * FH + 1;
  for (const y of [1, 9]) {
    if (stayed) {
      for (const { m, x0, x1 } of row) {
        if (!standing(m)) continue;
        for (const [end, dir] of [[x0, -1], [x1, 1]]) {
          const reach = Math.abs(end - middle(m)) - 1;
          for (let out = reach, i = 0; out > 3; out -= 3, i++) {
            line(pb, y, middle(m), Math.max(road + 4, peak(m) - 3 * i), middle(m) + dir * out, road, i === 0 ? color : thin);
          }
        }
      }
      continue;
    }
    for (let i = 0; i <= row.length; i++) {
      const a = i > 0 ? row[i - 1].m : null;
      const c = i < row.length ? row[i].m : null;
      if ((a !== null && !standing(a)) || (c !== null && !standing(c)) || (a === null && c === null)) continue;
      const xa = a === null ? s.bounds.x0 + 2 : middle(a);
      const xb = c === null ? s.bounds.x1 - 2 : middle(c);
      const za = a === null ? road : peak(a);
      const zb = c === null ? road : peak(c);
      // Between towers the cable sags almost to the road. To the shore it runs nearly straight.
      const sag = a !== null && c !== null ? Math.max(0, Math.min(za, zb) - road - 3) : 2;
      const at = (x: number): number => {
        const k = (x - xa) / (xb - xa);
        return Math.max(road, za + (zb - za) * k - 4 * sag * k * (1 - k));
      };
      for (let x = xa; x < xb; x += 0.5) line(pb, y, x, at(x), Math.min(xb, x + 0.5), at(Math.min(xb, x + 0.5)), color);
      for (let x = Math.ceil(xa) + 2; x < xb - 1; x += 3) line(pb, y, x, road, x, at(x), thin);
    }
  }
}

/** Cars on the road, one lane each way. */
function traffic(pb: PixelBuffer, s: Scene): void {
  const { x0, x1 } = s.bounds;
  const length = x1 - x0 - 3;
  const count = Math.max(1, Math.floor(length / (s.active ? 12 : 26)));
  const speed = s.active ? 7 : 1.2;
  for (const lane of [0, 1]) {
    for (let i = 0; i < count; i++) {
      const along = (s.time * speed + (i + lane * 0.4) * (length / count)) % length;
      // Whole pixels along the road.
      const x = Math.round(2 * (lane === 0 ? x0 + length - along : x0 + along)) / 2;
      const body = CARS[Math.floor(hash3(s.traits.seed, lane, i) * CARS.length)];
      const y = lane === 0 ? 3 : 6;
      pb.box(x, y, DECK + THICK, 3, 1, 2, body, shade(body, L.left), shade(body, L.right));
      pb.box(x + 1, y, DECK + THICK + 2, 1, 1, 1, shade(body, 1.1), C.navy, C.navy);
    }
  }
}

/** A small sailing boat. */
function sailboat(pb: PixelBuffer, x: number, y: number, cloth: Color): void {
  pb.box(x, y, 0, 4, 2, 1, C.soil, shade(C.white, L.left), shade(C.white, L.right));
  for (let k = 1; k < 11; k++) pb.point(x + 2, y + 1, k, C.soilDark);
  for (let k = 0; k < 8; k++) line(pb, y + 1, x + 2.5, 2 + k, x + 2.5 + (8 - k) / 5, 2 + k, cloth);
}
