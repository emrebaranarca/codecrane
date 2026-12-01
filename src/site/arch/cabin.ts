import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype, MassView } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawLogs, drawPine, drawSmoke, drawSurroundings } from '../draw-props';
import { C, L } from '../palette';
import { CATALOG, inOrder } from '../catalog';
import { K } from '../traits';

const DOOR = hex('#6a4230');
const family = (...colors: string[]): Color[] => colors.map(hex);

// Eight families of timber, one color per building in the group.
const PALETTES = inOrder(CATALOG.cabin.palette)({
  'warm brown': family('#b9783f', '#c8935a', '#a3653a', '#bf9468', '#94694a'),
  'light pine': family('#d9b382', '#e3c79a', '#c9a06a', '#ecd5ad', '#b98f5c'),
  walnut: family('#7a4f33', '#8d5f3e', '#6a422c', '#9a6c48', '#5f3b27'),
  whitewash: family('#ece3d0', '#d9cdb4', '#f4eee0', '#c9bc9f', '#e3d8c0'),
  'red barn': family('#a3423a', '#b85a4a', '#8f362f', '#c96f5c', '#7d2f2a'),
  'weathered gray': family('#9a9488', '#b0aa9c', '#857f73', '#c2bcae', '#746f64'),
  honey: family('#d8a04a', '#e6b866', '#c48a3a', '#efcb86', '#b07a30'),
  'forest green': family('#5f7d5a', '#77936f', '#4f6a4b', '#8fa886', '#44593f'),
});
const ROOFS = inOrder(CATALOG.cabin.roof)({
  red: hex('#a23e48'),
  green: hex('#3f7d5a'),
  'slate blue': hex('#4f6a8f'),
  brown: hex('#7a5a3c'),
  gray: hex('#6b7488'),
  navy: hex('#2f3a5c'),
  terracotta: hex('#c8694a'),
  charcoal: hex('#4a4a52'),
});
const SHUTTERS = inOrder(CATALOG.cabin.shutters)({
  teal: hex('#257179'),
  red: hex('#b13e53'),
  navy: hex('#29366f'),
  forest: hex('#2f5d3a'),
  mustard: hex('#d8a13c'),
  white: hex('#f4f4f4'),
});
const FLOWERS = ['#b13e53', '#ffcd75', '#b9a7e0', '#f4f4f4'].map(hex);
/** Stone for the ground floor: two tones and the mortar between them. */
const STONES: [Color, Color, Color][] = [
  [C.concrete, C.mist, C.slate],
  [hex('#d9cdb4'), hex('#b9a888'), hex('#8a7a60')],
  [hex('#8d8f98'), hex('#6b7488'), C.dusk],
];

/** Height of the gable above the walls, in pixels. Wide lodges get a shallower pitch. */
const pitch = (w: number): number => (w <= 12 ? 2 : 1);

/** A gable roof with its ridge along y, overhanging the walls by one unit. */
function gable(pb: PixelBuffer, m: MassView, z: number, roof: Color, snow: boolean): number {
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
        // Snow lies on the upper part of the roof, thinning toward the eaves.
        if (snow && hash3(cx, cy, 9) < 0.25 + k * 0.2) return cx < mid ? C.white : shade(C.white, 0.86);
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
  palettes: PALETTES,
  cap: [4, 2],
  clearance: () => 38,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wood = shade(m.wall, light);
    const woodLine = shade(m.wall, light * 0.78);
    const t = m.traits;
    const [a, b, joint] = STONES[t.pick(K.trim, STONES.length)];
    const stoneA = shade(a, light);
    const stoneB = shade(b, light);
    const mortar = shade(joint, light + 0.1);
    const glass = shade(C.navy, face === 0 ? 1 : 0.8);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const shutter = shade(SHUTTERS[t.pick(K.window, SHUTTERS.length)], light + 0.12);
    const flower = shade(FLOWERS[t.pick(K.accent, FLOWERS.length)], light + 0.1);
    const leaf = shade(C.green, light);
    // Some lodges have shutters on every window, some none at all.
    const shuttered = !t.chance(K.cornice, 0.25);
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
        if (k === 0 || k === 5) return shuttered ? shutter : wood;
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
    const t = m.traits;
    const color = ROOFS[t.pick(K.roofColor, ROOFS.length)];
    const height = gable(pb, m, z, m.slot === 0 ? color : shade(color, 0.9), t.chance(K.snow, 0.2));
    if (m.slot !== 0) return;
    // Stone chimney through one of the slopes; which one varies.
    const cx = t.chance(K.stack, 0.5) ? m.x + m.w - 3 : m.x + 1;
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
    drawSurroundings(pb, s, 0.85, drawPine);
    drawLogs(pb, s.pile.x, s.pile.y);
  },
};
