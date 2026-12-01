import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype, MassView } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawLogs, drawPine, drawSmoke } from '../draw-props';
import { C, L } from '../palette';

const ROOF = hex('#a23e48');
const DOOR = hex('#6a4230');

/** Height of the gable above the walls, in pixels. Wide lodges get a shallower pitch. */
const pitch = (w: number): number => (w <= 12 ? 2 : 1);

/** A gable roof with its ridge along y, overhanging the walls by one unit. */
function gable(pb: PixelBuffer, m: MassView, z: number, roof: Color): number {
  const rise = pitch(m.w);
  const x0 = m.x - 1;
  const x1 = m.x + m.w + 1;
  const y0 = m.y - 1;
  const depth = m.d + 2;
  const mid = (x0 + x1) / 2;
  const lit = roof;
  const litSpeck = shade(roof, 0.9);
  const dim = shade(roof, 0.78);
  const dimSpeck = shade(roof, 0.68);
  const trim = shade(roof, 0.7);
  const gableWall = shade(m.wall, L.left * 0.86);
  let k = 0;
  for (; x0 + k < x1 - k; k++) {
    const a = x0 + k;
    const width = x1 - k - a;
    pb.box(
      a,
      y0,
      z + k * rise,
      width,
      depth,
      rise,
      (cx, cy) => {
        const speck = hash3(cx, cy, 5) < 0.12;
        if (cx < mid) return speck ? litSpeck : lit;
        return speck ? dimSpeck : dim;
      },
      (u) => (u < 2 || u >= 2 * width - 2 ? trim : gableWall),
      shade(roof, 0.62),
    );
  }
  return k * rise;
}

/** A mountain lodge: stone ground floor, timber above, a steep red roof and a smoking chimney. */
export const cabin: Archetype = {
  id: 'cabin',
  label: 'Mountain lodge',
  walls: [hex('#b9783f'), hex('#c8935a'), hex('#a3653a'), hex('#bf9468'), hex('#94694a')],
  cap: [4, 2],
  clearance: () => 38,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wood = shade(m.wall, light);
    const woodLine = shade(m.wall, light * 0.78);
    const stoneA = shade(C.concrete, light);
    const stoneB = shade(C.mist, light);
    const mortar = shade(C.slate, light + 0.1);
    const glass = shade(C.navy, face === 0 ? 1 : 0.8);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const shutter = shade(C.teal, light + 0.12);
    const flower = shade(C.red, light + 0.1);
    const leaf = shade(C.green, light);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;

    return (u, v) => {
      const k = u % 6;
      if (floor === 0) {
        if (u >= door - 2 && u < door + 2 && v <= 5) {
          if (v === 5) return woodLine;
          return u === door && v === 2 ? C.sand : shade(DOOR, light + 0.1);
        }
        if (k >= 2 && k <= 3 && v >= 3 && v <= 5) {
          return hash3(m.seed, (u / 6) | 0, 21 + face) < 0.3 ? lit : glass;
        }
        if (v % 3 === 0) return mortar;
        const row = (v / 3) | 0;
        if ((u + row * 2) % 4 === 0) return mortar;
        return hash3(m.seed, (u + row * 2) >> 2, row + face * 8) < 0.5 ? stoneA : stoneB;
      }
      if (v === 0) return woodLine;
      if (v >= 2 && v <= 5) {
        if (k === 0 || k === 5) return shutter;
        const id = floor * 64 + ((u / 6) | 0);
        const h = hash3(m.seed, id, face);
        const on = h > 0.85 ? hash3(m.seed + m.lightTick, id, face) < 0.5 : h < 0.2;
        return on ? lit : glass;
      }
      if (v === 1 && k >= 1 && k <= 4) return hash3(m.seed, u, floor) < 0.45 ? flower : leaf;
      return v % 3 === 0 ? woodLine : wood;
    };
  },

  roof(pb, m, z) {
    const height = gable(pb, m, z, m.slot === 0 ? ROOF : shade(ROOF, 0.92));
    if (m.slot !== 0) return;
    // Stone chimney through the right-hand slope.
    const cx = m.x + m.w - 3;
    const cy = m.y + 2;
    const top = Math.round(height * 0.7) + 6;
    pb.box(cx, cy, z, 2, 2, top, C.dusk, shade(C.mist, L.left), shade(C.mist, L.right + 0.1));
    drawSmoke(pb, cx, cy, z + top, m.time, m.active);
  },

  ground(pb, s, pads) {
    const meadow = (_x: number, _y: number, h: number): Color => {
      if (h < 0.08) return C.lime;
      if (h > 0.975) return C.white;
      if (h > 0.95) return C.sand;
      return h > 0.86 ? C.green : C.leaf;
    };
    drawGround(pb, s.bounds, pads, { border: grass, yard: meadow }, s.path);
  },

  props(pb, s) {
    const b = s.bounds;
    drawPine(pb, b.x0, b.y1 - 5);
    drawPine(pb, b.x1 - 4, b.y1 - 5);
    drawPine(pb, b.x1 - 4, b.y0 + 2);
    drawPine(pb, b.x1 - 8, b.y0 + 1);
    drawPine(pb, s.hut.x, s.hut.y + 3);
    drawPine(pb, s.hut.x + 2, s.hut.y - 2);
    drawLogs(pb, s.pile.x, s.pile.y);
  },
};
