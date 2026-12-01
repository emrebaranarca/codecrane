import { type Color, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawBricks, drawSurroundings, drawToilet, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { CATALOG, inOrder } from '../catalog';
import { K } from '../traits';

const family = (...colors: string[]): Color[] => colors.map(hex);

// Ten families of container colors, one per stack.
const PALETTES = inOrder(CATALOG.prefab.palette)({
  'site office': family('#e9e4d6', '#4f8fd6', '#e08a3c', '#6fb07a', '#c9c2b4'),
  construction: family('#f6c445', '#f0f0ea', '#8d8f98', '#ef7d57', '#566c86'),
  pastel: family('#a8d5ba', '#f4b6a6', '#9fd3f0', '#f3e9c9', '#cdbfe3'),
  'shipping yard': family('#b5533c', '#2f4a7a', '#3f7d5a', '#d8a13c', '#8d8f98'),
  'all white': family('#f0f0ea', '#e6e6e0', '#dadad2', '#f6f6f2', '#cfcfc8'),
  teal: family('#3f8f8a', '#5fb0aa', '#2f6f6b', '#86c9c4', '#2a5a57'),
  red: family('#b5463c', '#d0655a', '#943830', '#e08a80', '#7a2d27'),
  sunny: family('#f6c445', '#f0a23c', '#f9da7a', '#e08a2a', '#fbe7a0'),
  'navy and white': family('#2f4a7a', '#f0f0ea', '#44629a', '#dadad2', '#23395f'),
  olive: family('#8f9a5a', '#6f7a44', '#a9b376', '#5a6436', '#c3cb96'),
});
const GRAVELS = [hex('#c4baa2'), hex('#b3b0a8'), hex('#cbb693')];
/** A painted band along each container, or none. */
const STRIPES = inOrder(CATALOG.prefab.stripe)<Color | null>({
  none: null,
  white: C.white,
  red: C.red,
  navy: C.navy,
  sand: C.sand,
  black: C.ink,
  orange: C.orange,
});
const DOORS = [C.dusk, hex('#6a4230'), C.navy, C.teal];

/** Stacked site containers: corrugated walls, one window each, a flat roof. */
export const prefab: Archetype = {
  id: 'prefab',
  label: 'Prefab',
  palettes: PALETTES,
  cap: [3, 2],
  clearance: () => 16,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    // Alternate floors differ slightly so the stacked containers read as separate boxes.
    const base = floor % 2 === 0 ? m.wall : shade(m.wall, 0.92);
    const ridge = shade(base, light);
    const groove = shade(base, light * 0.9);
    const rail = shade(base, light * 0.68);
    const glass = shade(C.navy, face === 0 ? 1 : 0.8);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const width = 2 * (face === 0 ? m.w : m.d);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    const t = m.traits;
    const stripe = STRIPES[t.pick(K.trim, STRIPES.length)];
    const band = stripe === null ? null : shade(stripe, light);
    const doorColor = shade(DOORS[t.pick(K.accent, DOORS.length)], light + 0.1);
    // Corrugated up and down, or planked side to side.
    const planked = t.chance(K.cornice, 0.35);
    // A wide window, or a small square one.
    const small = t.chance(K.window, 0.4);

    return (u, v) => {
      if (v === 0 || v === 7 || u === 0 || u === width - 1) return rail;
      if (u >= door - 2 && u < door + 2 && v <= 6) {
        return v >= 4 && v <= 5 ? lit : doorColor;
      }
      const bay = (u / 6) | 0;
      const k = u % 6;
      const inWindow = small ? k >= 2 && k <= 3 && v >= 4 && v <= 5 : k >= 1 && k <= 4 && v >= 3 && v <= 5;
      if (bay % 2 === 0 && inWindow) {
        return hash3(m.seed, floor * 64 + bay, face) < 0.5 ? lit : glass;
      }
      if (band !== null && v === 6) return band;
      return (planked ? v : u) % 2 === 0 ? ridge : groove;
    };
  },

  roof(pb, m, z) {
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    const rim = shade(m.wall, 0.78);
    pb.top(m.x, x1, m.y, y1, z, (x, y) => {
      if (x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1) return rim;
      return (x - m.x) % 2 === 0 ? C.white : C.concrete;
    });
    // What stands on the roof differs from stack to stack.
    const kind = Math.floor(m.traits.unit(K.roof, m.slot) * 4);
    if (kind !== 1) {
      pb.box(x1 - 4, m.y + 2, z, 2, 2, 2, C.white, shade(C.mist, L.left + 0.1), shade(C.mist, L.right + 0.1));
    }
    if (kind === 0) {
      // Satellite dish.
      pb.box(m.x + 2, m.y + 2, z, 1, 1, 3, C.slate, C.slate, C.dusk);
      pb.box(m.x + 2, m.y + 2, z + 3, 2, 1, 2, C.white, shade(C.white, 0.9), shade(C.white, 0.75));
    } else if (kind === 1) {
      // Solar panels: dark glass with a light grid.
      pb.box(m.x + 1, m.y + 1, z, m.w - 2, m.d - 2, 1, (x, y) => ((x - m.x) % 3 === 0 || (y - m.y) % 3 === 0 ? C.mist : C.navy), C.dusk, C.ink);
    } else if (kind === 2) {
      // A flag on a pole.
      for (let k = 0; k < 8; k++) pb.point(m.x + 2, m.y + 2, z + k, C.dusk);
      pb.box(m.x + 2, m.y + 2, z + 5, 1, 2, 3, C.red, C.red, shade(C.red, 0.8));
    }
  },

  ground(pb, s, pads) {
    const gravel = GRAVELS[s.traits.pick(K.hut, GRAVELS.length)];
    drawGround(pb, s.bounds, pads, {
      border: grass,
      yard: (_x, _y, h) => (h < 0.16 ? C.dirtDark : h > 0.9 ? C.mist : gravel),
    });
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.45, drawTree);
    drawToilet(pb, s.hut.x, s.hut.y + 3);
    drawBricks(pb, s.pile.x, s.pile.y);
  },
};
