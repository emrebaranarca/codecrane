import { hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawBricks, drawToilet, drawTree } from '../draw-props';
import { C, L } from '../palette';

const GRAVEL = hex('#c4baa2');

/** Stacked site containers: corrugated walls, one window each, a flat roof. */
export const prefab: Archetype = {
  id: 'prefab',
  label: 'Prefab',
  walls: [hex('#e9e4d6'), hex('#4f8fd6'), hex('#e08a3c'), hex('#6fb07a'), hex('#c9c2b4')],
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

    return (u, v) => {
      if (v === 0 || v === 7 || u === 0 || u === width - 1) return rail;
      if (u >= door - 2 && u < door + 2 && v <= 6) {
        return v >= 4 && v <= 5 ? lit : C.dusk;
      }
      const bay = (u / 6) | 0;
      const k = u % 6;
      if (bay % 2 === 0 && k >= 1 && k <= 4 && v >= 3 && v <= 5) {
        return hash3(m.seed, floor * 64 + bay, face) < 0.5 ? lit : glass;
      }
      return u % 2 === 0 ? ridge : groove;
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
    pb.box(x1 - 4, m.y + 2, z, 2, 2, 2, C.white, shade(C.mist, L.left + 0.1), shade(C.mist, L.right + 0.1));
    if (m.slot === 0) {
      // Satellite dish.
      pb.box(m.x + 2, m.y + 2, z, 1, 1, 3, C.slate, C.slate, C.dusk);
      pb.box(m.x + 2, m.y + 2, z + 3, 2, 1, 2, C.white, shade(C.white, 0.9), shade(C.white, 0.75));
    }
  },

  ground(pb, s, pads) {
    drawGround(pb, s.bounds, pads, {
      border: grass,
      yard: (_x, _y, h) => (h < 0.16 ? C.dirtDark : h > 0.9 ? C.mist : GRAVEL),
    });
  },

  props(pb, s) {
    const b = s.bounds;
    drawTree(pb, b.x0, b.y1 - 5);
    drawTree(pb, b.x1 - 4, b.y0 + 2);
    drawToilet(pb, s.hut.x, s.hut.y + 3);
    drawBricks(pb, s.pile.x, s.pile.y);
  },
};
