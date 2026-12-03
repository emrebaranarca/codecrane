import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass, soilSide } from '../draw-ground';
import { drawBush, drawCrates, drawHut, drawPine } from '../draw-props';
import { C, L } from '../palette';
import { water, waterSide } from '../shapes';
import { K } from '../traits';

const mixes = (...colors: string[]): Color[] => colors.map(hex);

// One wall, poured in sections: the tones of a family stay close together.
const PALETTES = inOrder(CATALOG.dam.palette)({
  concrete: mixes('#b4b8bd', '#adb1b6', '#bbbfc4', '#a6aaaf', '#b1b5ba'),
  'pale concrete': mixes('#d6d7d3', '#cfd0cc', '#dddeda', '#c8c9c5', '#d3d4d0'),
  'dark concrete': mixes('#7d828c', '#767b85', '#848993', '#6f747e', '#7a7f89'),
  granite: mixes('#a39a96', '#9b928e', '#aba29e', '#938a86', '#a0978c'),
  sandstone: mixes('#cfb98c', '#c7b184', '#d7c194', '#bfa97c', '#ccb689'),
  'red rock': mixes('#b57d66', '#ad755e', '#bd856e', '#a56d56', '#b27a63'),
  'green stone': mixes('#93a894', '#8ba08c', '#9bb09c', '#839884', '#90a591'),
  'blue gray': mixes('#8fa3b8', '#879bb0', '#97abc0', '#7f93a8', '#8ca0b5'),
});
const GATES = inOrder(CATALOG.dam.gates)({
  red: hex('#c8434b'),
  yellow: C.crane,
  blue: hex('#3f74c4'),
  green: hex('#3a9a62'),
  white: C.white,
  orange: C.orange,
});
/** The rock of the valley: face and shadow. */
const ROCKS: [Color, Color][] = [
  [hex('#8d8478'), hex('#776f64')],
  [hex('#a3765a'), hex('#8c6249')],
  [hex('#757b86'), hex('#626873')],
];
/** Width of one bay of the wall, in pixels: a chute between two buttresses. */
const BAY = 12;

const marginOf = (m: MassView): number => ((2 * m.w) % BAY) >> 1;
const standing = (m: MassView): boolean => Math.abs(m.built - m.target) < 1e-3;

/** Falling water at a pixel of a chute, or null where the water is let through no gate. */
function spill(m: MassView, u: number, height: number, light: number): Color | null {
  if (m.slot !== 0 || !standing(m)) return null;
  const bay = Math.floor((u - marginOf(m)) / BAY);
  // Every gate is open while work is going on. One is left running otherwise.
  if (!m.active && bay !== 0) return null;
  const h = hash3(u, Math.floor((height + m.time * (m.active ? 30 : 12)) / 3), 17);
  return shade(h < 0.45 ? C.white : h < 0.75 ? hex('#a9d8f2') : hex('#6db3e2'), light + 0.08);
}

/** Where the river runs below the wall, in world x. */
const river = (s: Scene): [number, number] => [0, s.tw];

/** A dam: one wall across a valley, a lake behind it, and gates that open while work is going on. */
export const dam: Archetype = {
  id: 'dam',
  label: 'Dam',
  palettes: PALETTES,
  row: 'wall',
  cap: [8, 8],
  clearance: () => 34,

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const face0 = shade(m.wall, light);
    const joint = shade(m.wall, light * 0.84);
    const stain = shade(m.wall, light * 0.92);
    const gate = shade(GATES[t.pick(K.accent, GATES.length)], light);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const floors = Math.max(1, Math.round(m.target));
    const top = floor === floors - 1;
    const margin = marginOf(m);

    return (u, v) => {
      const k = (((u - margin) % BAY) + BAY) % BAY;
      const inside = u >= margin && u < 2 * m.w - margin;
      if (face === 0 && inside && m.slot === 0 && k >= 2 && k <= 7) {
        // A chute, with its gate at the crest.
        const height = floor * FH + v;
        if (k === 2 || k === 7) return joint;
        const falling = spill(m, u, height, light);
        if (top && v >= 3) {
          if (v === 7) return joint;
          return falling !== null && v <= 5 ? falling : gate;
        }
        return falling ?? shade(m.wall, light * 0.78);
      }
      if (face === 0 && inside && m.slot !== 0 && floor === 0 && k >= 2 && k <= 7 && v >= 2 && v <= 5) {
        // The turbine hall at the foot of the wall.
        if (v === 5 || k === 2 || k === 7) return joint;
        return hash3(m.seed, u - k, 3) < (m.active ? 0.9 : 0.35) ? lit : C.navy;
      }
      if (v === 0) return joint;
      // Streaks where water has run down the concrete.
      return hash3(m.seed, u, 5) < 0.22 && hash3(m.seed, u >> 1, floor) < 0.7 ? stain : face0;
    };
  },

  trim(pb, m, floor, z) {
    // Buttresses between the bays, deeper toward the foot.
    const floors = Math.max(1, Math.round(m.target));
    const depth = Math.min(2, Math.ceil((floors - floor - 1) / 3));
    if (depth <= 0) return;
    const margin = marginOf(m) >> 1;
    const left = shade(m.wall, L.left * 1.06);
    const right = shade(m.wall, L.right);
    for (let x = m.x + margin; x < m.x + m.w; x += BAY / 2) {
      pb.box(x, m.y + m.d, z, 1, depth, FH, shade(m.wall, 1.05), left, right);
    }
  },

  roof(pb, m, z) {
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    const rail = shade(m.wall, 1.1);
    // A road along the crest, between parapets.
    pb.top(m.x, x1, m.y, y1, z, (x, y) => {
      if (y === m.y || y === y1 - 1) return rail;
      return y === m.y + 3 && (x & 3) < 2 ? C.white : C.slate;
    });
    pb.box(m.x, y1 - 1, z, m.w, 1, 2, rail, shade(m.wall, L.left * 1.08), shade(m.wall, L.right));
    if (m.slot !== 0) {
      const mid = m.x + (m.w >> 1);
      for (let k = 0; k < 7; k++) pb.point(mid, m.y + 1, z + k, C.dusk);
      pb.point(mid, m.y + 1, z + 7, m.active ? C.sand : C.mist);
      return;
    }
    // The hoists that lift the gates, one over each chute.
    const paint = GATES[m.traits.pick(K.accent, GATES.length)];
    const housed = m.traits.chance(K.roof, 0.5);
    const margin = marginOf(m) >> 1;
    for (let x = m.x + margin + 1; x + 3 <= x1; x += BAY / 2) {
      if (housed) {
        pb.box(x, y1 - 3, z, 3, 2, 6, paint, (u, v) => (v === 3 && u % 2 === 1 ? C.navy : shade(C.white, L.left)), shade(C.white, L.right));
      } else {
        pb.box(x, y1 - 2, z, 1, 1, 7, paint, shade(paint, L.left), shade(paint, L.right));
        pb.box(x + 2, y1 - 2, z, 1, 1, 7, paint, shade(paint, L.left), shade(paint, L.right));
        pb.box(x, y1 - 2, z + 7, 3, 1, 2, paint, shade(paint, L.left), shade(paint, L.right));
      }
    }
  },

  workGround(s, x, y) {
    const [r0, r1] = river(s);
    return y >= 11 && (x < r0 - 1 || x > r1);
  },

  deliveryStrip(s) {
    const { x0, y1 } = s.bounds;
    const y = y1 - 8;
    return {
      x: x0 + 6, y, horizontal: true, truck: { x: x0, y },
      quay: { x0, y0: y, x1: x0 + 22, y1 },
    };
  },

  ground(pb, s) {
    const b = s.bounds;
    const [r0, r1] = river(s);
    const foot = s.built.y1;
    const open = s.masses.some((m) => m.slot === 0 && standing(m));
    drawGround(pb, b, [], {
      border: (x, y, h) => (y >= foot && x >= r0 && x < r1 ? water(x, y, s.time) : grass(x, y, h)),
      yard: (x, y, h) => {
        if (y < 0) return h < 0.2 ? C.dirtDark : C.dirt;
        if (y >= foot && x >= r0 && x < r1) {
          // White water at the foot of the chutes.
          const foam = s.active ? 5 : 1;
          if (open && y < foot + foam && hash3(x, y + Math.floor(s.time * 6), 23) < 0.6) return C.white;
          return water(x, y, s.time);
        }
        if (x === r0 - 1 || x === r1) return h < 0.5 ? C.mist : C.slate;
        return h < 0.08 ? C.lime : h > 0.9 ? C.green : C.leaf;
      },
      side: (light, face) => {
        const soil = soilSide(light);
        const wet = waterSide(light);
        return (u, v) => {
          const x = b.x0 + (u >> 1);
          return face === 0 && x >= r0 && x < r1 ? wet(u, v) : soil(u, v);
        };
      },
    });

    // The lake, as deep as the wall lets it be, cut open at the edge of the plot.
    if (s.level > 0) {
      pb.top(b.x0, b.x1, b.y0, 0, s.level, (x, y) => water(x, y, s.time));
      pb.right(b.x1, b.y0, 0, 0, s.level, (u, v) =>
        shade(hex(hash3(u >> 1, v, 37) < 0.04 ? '#3f82c4' : '#2f6fb0'), 0.5 + (0.35 * v) / s.level),
      );
    }
  },

  props(pb, s) {
    const b = s.bounds;
    const t = s.traits;
    const [rock, dark] = ROCKS[t.pick(K.hut, ROCKS.length)];
    const left = Math.min(0, ...s.masses.map((m) => m.x));
    const right = Math.max(s.tw, ...s.masses.map((m) => m.x + m.w));
    const crest = Math.max(0, ...s.masses.map((m) => m.built)) * FH;

    // The sides of the valley, which the wall is keyed into.
    const cliff = (light: number) => (u: number, v: number): Color =>
      shade(hash3(u >> 2, v >> 1, 29) < 0.35 ? dark : rock, light);
    const turf = (x: number, y: number): Color => grass(x, y, hash3(x, y, 7));
    const step = (x: number, w: number, y: number, d: number, share: number): void => {
      const h = Math.max(2, Math.round(crest * share) + 2);
      pb.box(x, y, 0, w, d, h, turf, cliff(L.left), cliff(L.right));
    };
    for (const [x, w] of [[b.x0, left - b.x0], [right, b.x1 - right]]) {
      step(x, w, -2, 9, 1);
      step(x, w, 7, 2, 0.6);
      step(x, w, 9, 2, 0.25);
    }
    const top = Math.max(2, Math.round(crest) + 2);
    if (t.chance(K.trees, 0.7)) bushAt(pb, b.x0 + 2, 2, top);
    if (t.unit(K.trees, 1) < 0.7) bushAt(pb, b.x1 - 5, 2, top);

    // A barge under the crane, and the keeper's hut on the bank.
    pb.box(s.pile.x - 1, s.pile.y - 1, 0, 7, 5, 1, shade(C.soil, 1.2), shade(C.soilDark, L.left), shade(C.soilDark, L.right));
    drawCrates(pb, s.pile.x, s.pile.y);
    if (right - s.tw >= 6) drawHut(pb, right - 3, s.built.y1 + (s.settlementQuay ? 5 : 6), [C.white, C.sand, C.sky][t.pick(K.snow, 3)]);
    if (s.settlementQuay) return;
    for (let i = 0, x = b.x0 + 1; x < b.x1 - 3; i++, x += 5) {
      if (x + 3 >= -1 && x <= s.tw + 1) continue;
      if (x + 4 > right - 4 && x < right + 1) continue;
      const roll = t.unit(K.trees, i + 10);
      if (roll < 0.45) drawPine(pb, x, b.y1 - 5);
      else if (roll < 0.65) drawBush(pb, x, b.y1 - 4);
    }
  },
};

/** A shrub on top of a cliff. */
function bushAt(pb: PixelBuffer, x: number, y: number, z: number): void {
  pb.box(x, y, z, 2, 2, 3, C.leaf, C.green, C.teal);
}
