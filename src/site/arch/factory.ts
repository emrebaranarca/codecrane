import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype, MassView } from '../archetype';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawHut, drawSmoke, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { CATALOG, inOrder } from '../catalog';
import { K } from '../traits';

const CHIMNEY = 24;
const family = (...colors: string[]): Color[] => colors.map(hex);

// Eight families of walls, one color per hall.
const PALETTES = inOrder(CATALOG.factory.palette)({
  'red brick': family('#b5533c', '#c8744a', '#9c4a3a', '#b98a6a', '#8d8f98'),
  'yellow brick': family('#d8b36a', '#e3c684', '#c49a52', '#ecd59e', '#b0863f'),
  concrete: family('#b9bec6', '#a3a9b3', '#cfd3d9', '#8f96a1', '#c3c8cf'),
  'dark brick': family('#7d4638', '#93574a', '#6a392e', '#a86a5a', '#5c3027'),
  'painted blue': family('#5f86b8', '#7a9cc8', '#4a6e9e', '#93b0d6', '#3f5f8a'),
  'green steel': family('#5f8f78', '#78a58f', '#4d7a64', '#93b9a5', '#3f6652'),
  white: family('#e6e6e0', '#d3d3cc', '#f0f0ea', '#c0c0b8', '#dadad2'),
  orange: family('#d9824a', '#e69a66', '#c26d38', '#f0b488', '#a85a2a'),
});
/** Roof sheeting: the low strips and the ridge. */
const ROOFS = inOrder(CATALOG.factory.roof)<[Color, Color]>({
  slate: [C.slate, C.mist],
  teal: [hex('#4f7a80'), hex('#8fb8bd')],
  rust: [hex('#8a5a48'), hex('#c08a70')],
  light: [C.mist, C.white],
  dark: [C.dusk, C.slate],
});
/** Bands at the top of a chimney: two alternating colors. */
const BANDS: [Color, Color][] = [
  [C.white, C.red],
  [C.white, C.orange],
  [C.white, C.blue],
  [C.crane, C.ink],
  [C.dusk, C.dusk],
];
const DAYLIGHT = [hex('#73eff6'), hex('#e6f0f2'), hex('#bff0a8'), hex('#f3e2a9')];
const YARDS = [hex('#4a5370'), hex('#5a5f66'), hex('#6b6660')];
/** The stripe along the base of the walls: two alternating colors, or none. */
const BASES: ([Color, Color] | null)[] = [[C.crane, C.ink], [C.white, C.red], null];

/** A sawtooth roof: three-unit bays rising toward +x, each ending in a strip of glazing. */
function sawtooth(pb: PixelBuffer, m: MassView, z: number): void {
  const t = m.traits;
  const day = shade(DAYLIGHT[t.pick(K.glass, DAYLIGHT.length)], 0.82);
  const glow = m.active ? C.sand : day;
  const glazing = (u: number, v: number): Color => (u % 4 === 3 || v === 0 ? C.dusk : glow);
  const profile = shade(m.wall, L.left);
  const [sheet, ridge] = ROOFS[t.pick(K.roofColor, ROOFS.length)];
  for (let bay = 0; bay < m.w / 3; bay++) {
    for (let k = 0; k < 3 && bay * 3 + k < m.w; k++) {
      pb.box(
        m.x + bay * 3 + k,
        m.y,
        z,
        1,
        m.d,
        1 + 2 * k,
        k === 2 ? ridge : shade(sheet, 1 + k * 0.14),
        profile,
        k === 2 ? glazing : shade(sheet, 0.9),
      );
    }
  }
}

/** A factory: low brick halls under sawtooth roofs. The chimneys smoke while the agent works. */
export const factory: Archetype = {
  id: 'factory',
  label: 'Factory',
  palettes: PALETTES,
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
    const base = BASES[m.traits.pick(K.trim, BASES.length)];
    // Brick laid in courses, or sheet metal in vertical ribs.
    const ribbed = m.traits.chance(K.window, 0.35);

    return (u, v) => {
      if (floor === 0) {
        // Roller shutter.
        if (u >= door - 5 && u < door + 5 && v <= 6) {
          if (v === 6 || u === door - 5 || u === door + 4) return frame;
          return v % 2 === 0 ? shutterA : shutterB;
        }
        // Hazard stripe along the base.
        if (v === 0) return base === null ? mortar : base[(u >> 1) & 1];
      } else if (v === 0) {
        return mortar;
      }
      const k = u % 6;
      if (k >= 1 && k <= 4 && v >= 2 && v <= 6) {
        if (v === 4) return frame;
        const id = floor * 64 + ((u / 6) | 0);
        return hash3(m.seed, id, face) < litShare ? lit : glass;
      }
      if (ribbed) return u % 3 === 0 ? mortar : brick;
      const row = v >> 1;
      return v % 2 === 1 && (u + (row & 1) * 2) % 4 === 0 ? mortar : brick;
    };
  },

  roof(pb, m, z) {
    sawtooth(pb, m, z);
    if (m.slot !== 0) return;
    const [bandA, bandB] = BANDS[m.traits.pick(K.stack, BANDS.length)];
    const band = (v: number, light: number): Color => shade(v % 4 < 2 ? bandA : bandB, light);
    const stack = (x: number, y: number): void => {
      pb.box(
        x,
        y,
        z,
        2,
        2,
        CHIMNEY,
        C.ink,
        (_u, v) => (v >= CHIMNEY - 6 ? band(v, 1) : shade(m.wall, L.left - 0.06)),
        (_u, v) => (v >= CHIMNEY - 6 ? band(v, 0.8) : shade(m.wall, L.right)),
      );
      if (m.active) drawSmoke(pb, x, y, z + CHIMNEY, m.time + x, true);
    };
    // One to three chimneys, as the hall's depth allows.
    const count = 1 + Math.floor(m.traits.unit(K.stack, 1) * 3);
    stack(m.x + 1, m.y + 1);
    if (count >= 2 && m.d >= 9) stack(m.x + 1, m.y + 5);
    if (count >= 3 && m.d >= 15) stack(m.x + 1, m.y + 9);
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    const yard = YARDS[s.traits.pick(K.hut, YARDS.length)];
    drawGround(pb, b, pads, {
      border: grass,
      yard: (x, y, h) => {
        // A dashed lane line across the front of the yard.
        if (y === b.y1 - 4 && x % 4 < 2) return C.crane;
        return h < 0.12 ? shade(yard, 0.9) : h > 0.96 ? C.slate : yard;
      },
    });
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.3, drawTree);
    drawHut(pb, s.hut.x, s.hut.y, [C.concrete, C.sand, C.sky][s.traits.pick(K.snow, 3)]);
    drawCrates(pb, s.pile.x, s.pile.y);
  },
};
