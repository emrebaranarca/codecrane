import { hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawBricks, drawHut, drawTree } from '../draw-props';
import { C, L } from '../palette';

/** An office tower: tall, glazed, with a parapet roof. No height cap. */
export const tower: Archetype = {
  id: 'tower',
  label: 'Office tower',
  walls: [hex('#ece6d8'), hex('#e39a6d'), hex('#9fb7c9'), hex('#f0cf85'), hex('#a9c79a')],
  cap: [999, 999],
  clearance: (floors) => 14 + Math.min(12, Math.round(floors * 1.5)),

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const wallHi = shade(m.wall, light + 0.1);
    const line = shade(m.wall, light * 0.76);
    const glass = shade(C.navy, face === 0 ? 1 : 0.78);
    const glassHi = shade(C.blue, face === 0 ? 1 : 0.78);
    const lit = shade(C.sand, face === 0 ? 1 : 0.88);
    const width = 2 * (face === 0 ? m.w : m.d);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;

    return (u, v) => {
      if (v === 0) return line;
      const k = u % 6;
      if (floor === 0) {
        if (u >= door - 3 && u < door + 3) {
          if (v === 7) return line;
          return u === door - 3 || u === door + 2 ? line : lit;
        }
        if (k >= 1 && k <= 4 && v >= 1 && v <= 6) return v === 6 && k === 1 ? glassHi : glass;
      } else if (k >= 1 && k <= 4 && v >= 2 && v <= 5) {
        const id = floor * 64 + ((u / 6) | 0);
        const h = hash3(m.seed, id, face);
        const on = h > 0.82 ? hash3(m.seed + m.lightTick, id, face) < 0.5 : h < 0.22;
        if (on) return lit;
        return v === 5 && k === 1 ? glassHi : glass;
      }
      if (face === 0 && u === width - 1) return wallHi;
      return wall;
    };
  },

  roof(pb, m, z) {
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    const rz = z + 2;

    // Parapet.
    pb.left(m.x, x1, y1, z, rz, shade(m.wall, L.left));
    pb.right(x1, m.y, y1, z, rz, shade(m.wall, L.right));
    const shadow = shade(C.slate, 0.84);
    pb.top(m.x, x1, m.y, y1, rz, (x, y) => {
      if (x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1) return m.wall;
      return x === m.x + 1 || y === m.y + 1 ? shadow : C.slate;
    });

    // Air conditioning units.
    const ac = (x: number, y: number): void =>
      pb.box(x, y, rz, 2, 2, 2, C.white, shade(C.mist, L.left + 0.1), shade(C.mist, L.right + 0.1));
    ac(x1 - 4, m.y + 2);
    if (m.d >= 9 && hash3(m.seed, 1, 1) < 0.6) ac(x1 - 4, m.y + 5);

    // Stair bulkhead, and an antenna on a tall main tower.
    if (m.w >= 9 && m.d >= 9) {
      const bx = m.x + 2;
      const by = m.y + 2;
      pb.box(
        bx,
        by,
        rz,
        3,
        3,
        5,
        shade(m.wall, 0.94),
        (u, v) => (u >= 2 && u <= 3 && v <= 3 ? C.dusk : shade(m.wall, L.left - 0.08)),
        shade(m.wall, L.right - 0.06),
      );
      if (m.slot === 0 && m.target >= 6) {
        for (let k = 0; k < 9; k++) pb.point(bx + 1, by + 1, rz + 5 + k, C.dusk);
        pb.point(bx + 1, by + 1, rz + 14, m.blink ? C.orange : C.red);
      }
    }
  },

  ground(pb, s, pads) {
    drawGround(pb, s.bounds, pads, {
      border: grass,
      yard: (_x, _y, h) => (h < 0.14 ? C.dirtDark : h > 0.97 ? C.mist : C.dirt),
    });
  },

  props(pb, s) {
    const b = s.bounds;
    drawTree(pb, b.x0, b.y1 - 5);
    drawTree(pb, b.x1 - 4, b.y1 - 5);
    drawTree(pb, b.x1 - 4, b.y0 + 2);
    drawHut(pb, s.hut.x, s.hut.y);
    drawBricks(pb, s.pile.x, s.pile.y);
  },
};
