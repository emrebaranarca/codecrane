import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype, MassView } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawHut, drawSmoke, drawTree } from '../draw-props';
import { C, L } from '../palette';

const ASPHALT = hex('#4a5370');
const CHIMNEY = 24;

/** A sawtooth roof: three-unit bays rising toward +x, each ending in a strip of glazing. */
function sawtooth(pb: PixelBuffer, m: MassView, z: number): void {
  const glow = m.active ? C.sand : shade(C.cyan, 0.82);
  const glazing = (u: number, v: number): Color => (u % 4 === 3 || v === 0 ? C.dusk : glow);
  const profile = shade(m.wall, L.left);
  for (let bay = 0; bay < m.w / 3; bay++) {
    for (let k = 0; k < 3; k++) {
      pb.box(
        m.x + bay * 3 + k,
        m.y,
        z,
        1,
        m.d,
        1 + 2 * k,
        k === 2 ? C.mist : shade(C.slate, 1 + k * 0.14),
        profile,
        k === 2 ? glazing : shade(C.slate, 0.9),
      );
    }
  }
}

/** A factory: low brick halls under sawtooth roofs. The chimneys smoke while the agent works. */
export const factory: Archetype = {
  id: 'factory',
  label: 'Factory',
  walls: [hex('#b5533c'), hex('#c8744a'), hex('#9c4a3a'), hex('#b98a6a'), hex('#8d8f98')],
  cap: [3, 2],
  clearance: () => 44,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const brick = shade(m.wall, light);
    const mortar = shade(m.wall, light * 0.74);
    const glass = shade(C.sky, face === 0 ? 0.62 : 0.5);
    const lit = shade(C.sand, face === 0 ? 1 : 0.88);
    const frame = shade(C.dusk, 1);
    const shutterA = shade(C.concrete, light);
    const shutterB = shade(C.mist, light);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    const litShare = m.active ? 0.75 : 0.15;

    return (u, v) => {
      if (floor === 0) {
        // Roller shutter.
        if (u >= door - 5 && u < door + 5 && v <= 6) {
          if (v === 6 || u === door - 5 || u === door + 4) return frame;
          return v % 2 === 0 ? shutterA : shutterB;
        }
        // Hazard stripe along the base.
        if (v === 0) return ((u >> 1) & 1) === 0 ? C.crane : C.ink;
      } else if (v === 0) {
        return mortar;
      }
      const k = u % 6;
      if (k >= 1 && k <= 4 && v >= 2 && v <= 6) {
        if (v === 4) return frame;
        const id = floor * 64 + ((u / 6) | 0);
        return hash3(m.seed, id, face) < litShare ? lit : glass;
      }
      const row = v >> 1;
      return v % 2 === 1 && (u + (row & 1) * 2) % 4 === 0 ? mortar : brick;
    };
  },

  roof(pb, m, z) {
    sawtooth(pb, m, z);
    if (m.slot !== 0) return;
    const stack = (x: number, y: number): void => {
      pb.box(
        x,
        y,
        z,
        2,
        2,
        CHIMNEY,
        C.ink,
        (_u, v) =>
          v >= CHIMNEY - 6 ? (v % 4 < 2 ? C.white : C.red) : shade(m.wall, L.left - 0.06),
        (_u, v) =>
          v >= CHIMNEY - 6
            ? v % 4 < 2
              ? shade(C.white, 0.8)
              : shade(C.red, 0.8)
            : shade(m.wall, L.right),
      );
      if (m.active) drawSmoke(pb, x, y, z + CHIMNEY, m.time + x, true);
    };
    stack(m.x + 1, m.y + 1);
    if (m.w >= 18) stack(m.x + 1, m.y + 5);
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    drawGround(pb, b, pads, {
      border: grass,
      yard: (x, y, h) => {
        // A dashed lane line across the front of the yard.
        if (y === b.y1 - 4 && x % 4 < 2) return C.crane;
        return h < 0.12 ? shade(ASPHALT, 0.9) : h > 0.96 ? C.slate : ASPHALT;
      },
    });
  },

  props(pb, s) {
    const b = s.bounds;
    drawTree(pb, b.x0, b.y1 - 5);
    drawTree(pb, b.x1 - 4, b.y0 + 2);
    drawHut(pb, s.hut.x, s.hut.y, C.concrete);
    drawCrates(pb, s.pile.x, s.pile.y);
  },
};
