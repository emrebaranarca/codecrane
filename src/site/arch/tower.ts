import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype, MassView } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawBricks, drawHut, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { CATALOG, inOrder } from '../catalog';
import { K } from '../traits';

const family = (...colors: string[]): Color[] => colors.map(hex);

// Twelve families of wall colors. One color per building in the group.
const PALETTES = inOrder(CATALOG.tower.palette)({
  'warm stone': family('#ece6d8', '#e39a6d', '#9fb7c9', '#f0cf85', '#a9c79a'),
  steel: family('#c9d6df', '#8fa9bd', '#6f8aa3', '#b7c4cf', '#9bb0c2'),
  brick: family('#c8694a', '#d98a5f', '#b4553d', '#e0a070', '#a8483a'),
  pastel: family('#f2d9c4', '#f4b6a6', '#c7dccf', '#f3e2a9', '#cdbfe3'),
  graphite: family('#5a6478', '#78839a', '#4a5266', '#8a94a8', '#6b7488'),
  terracotta: family('#e8c9a0', '#d98f5c', '#c9a27a', '#f0dcb8', '#b97a56'),
  'sea glass': family('#d5ece4', '#8fcfc0', '#5fa8a0', '#b8e0d0', '#77b8b0'),
  rose: family('#f3d6d6', '#e8a0a8', '#c97a86', '#f6e3df', '#d98f9a'),
  olive: family('#dfe2c4', '#b5bd7c', '#8f9a5a', '#ecebd3', '#a3ab6a'),
  'ivory and gold': family('#f5efdc', '#e6c66a', '#c9a94a', '#faf3e0', '#d9b85a'),
  midnight: family('#2f3a5c', '#44527a', '#39466b', '#566490', '#3c4a70'),
  lilac: family('#e3dcf2', '#b9a7e0', '#9580c9', '#efeaf8', '#a893d6'),
});

/** Glass: the pane, and the glint in its corner. */
const GLASS = inOrder(CATALOG.tower.glass)<[Color, Color]>({
  navy: [hex('#29366f'), hex('#3b5dc9')],
  teal: [hex('#1f5a61'), hex('#38a0a0')],
  bronze: [hex('#5a4636'), hex('#a37a4a')],
  smoke: [hex('#333c57'), hex('#566c86')],
  emerald: [hex('#1f5a3c'), hex('#38b764')],
  plum: [hex('#4a2f5d'), hex('#8a5aa8')],
});
const LIGHTS = [hex('#ffcd75'), hex('#fff1c9'), hex('#c9f2f6')];
const ACCENTS = [C.red, C.teal, C.sand, C.sky, C.orange, C.green];
const CROWN_COLORS = [hex('#5fa8a0'), C.slate, hex('#8a5a48'), C.dusk];

/** Window shapes. Each says whether a pixel of one floor's wall is glass. */
type Glazing = (k: number, v: number, u: number) => boolean;
const WINDOWS = inOrder(CATALOG.tower.windows)<Glazing>({
  // A square window in each bay.
  punched: (k, v) => k >= 1 && k <= 4 && v >= 2 && v <= 5,
  // A band of glass along the whole floor, broken by a pier every other bay.
  ribbon: (_k, v, u) => v >= 2 && v <= 5 && u % 12 !== 0,
  // Full-height glass, for a vertical look.
  tall: (k, v) => k >= 1 && k <= 4 && v >= 1 && v <= 6,
  // Two narrow windows per bay.
  paired: (k, v) => (k === 1 || k === 2 || k === 4 || k === 5) && v >= 2 && v <= 5,
  // Four small panes per bay.
  grid: (k, v) => (k === 1 || k === 2 || k === 4 || k === 5) && (v === 2 || v === 3 || v === 5 || v === 6),
});
/** The main tower's tops, in the catalog's order. The roof code switches on the position. */
const ROOF = Object.fromEntries(CATALOG.tower.roof.options.map((o, i) => [o.name, i])) as Record<
  (typeof CATALOG.tower.roof.options)[number]['name'],
  number
>;

/** A stepped pyramid of the given color, for a crown. Returns its height. */
function pyramid(pb: PixelBuffer, m: MassView, z: number, color: Color, inset: number): number {
  let k = 0;
  for (; m.w - 2 * (inset + k) > 0 && m.d - 2 * (inset + k) > 0; k++) {
    pb.box(
      m.x + inset + k,
      m.y + inset + k,
      z + k * 2,
      m.w - 2 * (inset + k),
      m.d - 2 * (inset + k),
      2,
      color,
      shade(color, L.left),
      shade(color, L.right),
    );
  }
  return k * 2;
}

function needle(pb: PixelBuffer, x: number, y: number, z: number, height: number, blink: boolean): void {
  for (let k = 0; k < height; k++) pb.point(x, y, z + k, C.dusk);
  pb.point(x, y, z + height, blink ? C.orange : C.red);
}

function airCon(pb: PixelBuffer, x: number, y: number, z: number): void {
  pb.box(x, y, z, 2, 2, 2, C.white, shade(C.mist, L.left + 0.1), shade(C.mist, L.right + 0.1));
}

function waterTank(pb: PixelBuffer, x: number, y: number, z: number): void {
  for (const [dx, dy] of [[0, 0], [2, 0], [0, 2], [2, 2]]) pb.point(x + dx, y + dy, z, C.dusk);
  pb.box(x, y, z + 2, 3, 3, 5, shade(C.soil, 1.2), shade(C.soil, L.left), shade(C.soilDark, 1));
  pb.box(x, y, z + 7, 3, 3, 1, C.dusk, C.dusk, C.ink);
}

/** An office tower: tall, glazed, with a crown. No height cap. */
export const tower: Archetype = {
  id: 'tower',
  label: 'Office tower',
  palettes: PALETTES,
  cap: [999, 999],
  clearance: (floors) => 26 + Math.min(12, Math.round(floors * 1.5)),

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const dim = face === 0 ? 1 : 0.8;
    const wall = shade(m.wall, light);
    const wallHi = shade(m.wall, light + 0.12);
    const line = shade(m.wall, light * 0.76);
    const [pane, glint] = GLASS[t.pick(K.glass, GLASS.length)];
    const glass = shade(pane, dim);
    const glassHi = shade(glint, dim);
    const lit = shade(LIGHTS[t.pick(K.accent, LIGHTS.length)], face === 0 ? 1 : 0.9);
    const isGlass = WINDOWS[t.pick(K.window, WINDOWS.length)];
    const width = 2 * (face === 0 ? m.w : m.d);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    // A lighter band every few floors, or none.
    const every = [0, 3, 4, 5][t.pick(K.cornice, 4)];
    const cornice = every > 0 && floor % every === every - 1;
    const pilasters = t.chance(K.trim, 0.4);
    const awning = shade(ACCENTS[t.pick(K.roofColor, ACCENTS.length)], light + 0.1);
    const share = 0.14 + t.unit(K.window, 1) * 0.2;

    return (u, v) => {
      if (v === 0) return line;
      const k = u % 6;
      if (floor === 0) {
        if (v === 7) return awning;
        if (u >= door - 3 && u < door + 3) return u === door - 3 || u === door + 2 ? line : lit;
        if (k >= 1 && k <= 4 && v >= 1 && v <= 6) return v === 6 && k === 1 ? glassHi : glass;
        return wall;
      }
      if (pilasters && (u === 0 || u === width - 1)) return wallHi;
      if (isGlass(k, v, u)) {
        const id = floor * 64 + ((u / 6) | 0);
        const h = hash3(m.seed, id, face);
        const on = h > 0.86 ? hash3(m.seed + m.lightTick, id, face) < 0.5 : h < share;
        if (on) return lit;
        return v === 5 && k === 1 ? glassHi : glass;
      }
      if (cornice && v === 7) return wallHi;
      if (face === 0 && u === width - 1) return wallHi;
      return wall;
    };
  },

  roof(pb, m, z) {
    const t = m.traits;
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    const rz = z + 2;
    const main = m.slot === 0;
    // The main tower and each wing choose their own top.
    const kind = main ? t.pick(K.roof, CATALOG.tower.roof.options.length) : Math.floor(t.unit(K.wingRoof, m.slot) * 4);
    const garden = main ? kind === ROOF.garden : kind === 2;

    // Parapet, and the roof surface inside it.
    pb.left(m.x, x1, y1, z, rz, shade(m.wall, L.left));
    pb.right(x1, m.y, y1, z, rz, shade(m.wall, L.right));
    const cx = m.x + (m.w >> 1);
    const cy = m.y + (m.d >> 1);
    const helipad = main && kind === ROOF.helipad && m.w >= 9;
    pb.top(m.x, x1, m.y, y1, rz, (x, y) => {
      if (x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1) return m.wall;
      if (garden) return hash3(x, y, m.seed) < 0.2 ? C.lime : C.green;
      if (helipad) {
        const dx = x - cx;
        const dy = y - cy;
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        if (ring === 3) return C.sand;
        if (ring <= 1 && (Math.abs(dx) === 1 || dy === 0)) return C.white;
      }
      if (!main && kind === 3 && x >= m.x + 2 && x < x1 - 2 && y >= m.y + 2 && y < y1 - 2) return C.cyan;
      return x === m.x + 1 || y === m.y + 1 ? shade(C.slate, 0.84) : C.slate;
    });

    if (!main) {
      if (kind === 0) airCon(pb, x1 - 4, m.y + 2, rz);
      if (kind === 1 && m.w >= 6 && m.d >= 6) waterTank(pb, m.x + 2, m.y + 2, rz);
      if (kind === 2) drawBushOnRoof(pb, m.x + 2, m.y + 2, rz);
      return;
    }

    const tall = m.target >= 6;
    const crown = CROWN_COLORS[t.pick(K.stack, CROWN_COLORS.length)];
    if (kind === ROOF.stepped && m.w >= 9) {
      // Stepped crown: two setbacks, like an old skyscraper.
      const tier = (inset: number, base: number, height: number): void =>
        pb.box(
          m.x + inset,
          m.y + inset,
          base,
          m.w - 2 * inset,
          m.d - 2 * inset,
          height,
          shade(m.wall, 0.95),
          (u, v) => (v === height - 1 ? shade(m.wall, L.left + 0.1) : u % 4 === 1 && v >= 1 && v < height - 2 ? C.dusk : shade(m.wall, L.left)),
          shade(m.wall, L.right),
        );
      tier(2, rz, 6);
      if (m.w >= 12) tier(4, rz + 6, 5);
      if (tall) needle(pb, cx, cy, rz + (m.w >= 12 ? 11 : 6), 8, m.blink);
    } else if (kind === ROOF.pyramid) {
      const height = pyramid(pb, m, rz, crown, 1);
      if (tall) needle(pb, cx, cy, rz + height, 6, m.blink);
    } else if (kind === ROOF.garden) {
      drawBushOnRoof(pb, m.x + 2, m.y + 2, rz);
      if (m.w >= 9) drawBushOnRoof(pb, x1 - 4, y1 - 4, rz);
      airCon(pb, x1 - 4, m.y + 2, rz);
    } else if (kind === ROOF['water tank'] && m.w >= 9) {
      waterTank(pb, m.x + 2, m.y + 2, rz);
      airCon(pb, x1 - 4, m.y + 2, rz);
    } else if (kind === ROOF.helipad) {
      airCon(pb, x1 - 3, m.y + 1, rz);
    } else {
      // Flat roof with a stair bulkhead, air conditioning and an antenna.
      airCon(pb, x1 - 4, m.y + 2, rz);
      if (m.d >= 9 && hash3(m.seed, 1, 1) < 0.6) airCon(pb, x1 - 4, m.y + 5, rz);
      if (m.w >= 9 && m.d >= 9) {
        pb.box(
          m.x + 2,
          m.y + 2,
          rz,
          3,
          3,
          5,
          shade(m.wall, 0.94),
          (u, v) => (u >= 2 && u <= 3 && v <= 3 ? C.dusk : shade(m.wall, L.left - 0.08)),
          shade(m.wall, L.right - 0.06),
        );
        if (tall) needle(pb, m.x + 3, m.y + 3, rz + 5, 9, m.blink);
      }
    }
  },

  ground(pb, s, pads) {
    // The yard's surface varies a little from project to project.
    const yard = [C.dirt, hex('#c9c2b4'), hex('#bfae8e')][s.traits.pick(K.hut, 3)];
    drawGround(pb, s.bounds, pads, {
      border: grass,
      yard: (_x, _y, h) => (h < 0.14 ? shade(yard, 0.88) : h > 0.97 ? C.mist : yard),
    });
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.5, drawTree);
    drawHut(pb, s.hut.x, s.hut.y, [C.sky, C.sand, C.white, C.orange][s.traits.pick(K.snow, 4)]);
    drawBricks(pb, s.pile.x, s.pile.y);
  },
};

/** A shrub in a planter, lifted to roof height. */
function drawBushOnRoof(pb: PixelBuffer, x: number, y: number, z: number): void {
  pb.box(x, y, z, 2, 2, 3, C.leaf, C.green, C.teal);
  pb.point(x + 1, y + 1, z + 3, C.lime);
}
