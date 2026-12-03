import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawLamp, drawPine, drawSurroundings } from '../draw-props';
import { C, L } from '../palette';
import { disc, turned } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.observatory.palette)({
  white: coats('#e9eaec', '#dddfe2', '#f1f2f3', '#d0d3d7', '#e4e5e8'),
  'pale stone': coats('#d8d0bc', '#ccc3ad', '#e2dbca', '#bfb59e', '#d3cab5'),
  'red brick': coats('#b0604a', '#a05540', '#be705a', '#924b38', '#a85a45'),
  gray: coats('#a2a8b2', '#949aa5', '#b0b6bf', '#868c97', '#9ca2ad'),
  navy: coats('#4c6091', '#425585', '#576c9e', '#384a76', '#475b8b'),
  sand: coats('#dcc08e', '#d0b37f', '#e6cda1', '#c3a56f', '#d7ba87'),
  green: coats('#86a88c', '#799b7f', '#94b59a', '#6c8e72', '#80a286'),
  plum: coats('#9a7a98', '#8d6d8b', '#a888a6', '#7f607d', '#947492'),
});
const DOMES = inOrder(CATALOG.observatory.dome)({
  white: hex('#f0f1f3'),
  silver: hex('#aeb9c6'),
  copper: hex('#63ab95'),
  gold: hex('#dfae48'),
  blue: hex('#4a74b4'),
  dark: hex('#4d5366'),
});

/**
 * A dome over a round wall, with a slit the telescope looks out of. `turn` is
 * where the slit points, from 0 to 1 around.
 */
function dome(pb: PixelBuffer, m: MassView, x: number, y: number, z: number, r: number, color: Color, turn: number, ribs: boolean): void {
  // A hemisphere as it looks from here: a unit across is about 2.4 pixels up.
  const high = r * 2.3;
  const inside = m.active ? hex('#fff0bd') : C.ink;
  turned(
    pb,
    x,
    y,
    (k) => ({ r: r * Math.cos((k * Math.PI) / 2), z: z + high * Math.sin((k * Math.PI) / 2) }),
    Math.ceil(r * 6),
    (angle, at) => {
      const off = Math.abs(((angle - turn + 1.5) % 1) - 0.5);
      const here = r * Math.sqrt(Math.max(0, 1 - ((at - z) / high) ** 2));
      // The slit is as wide at the top as at the foot.
      if (off * 2 * Math.PI * here < Math.max(0.6, r * 0.16) && at > z + high * 0.2) return inside;
      if (at < z + 1) return shade(color, 0.75);
      return ribs && Math.floor(angle * 24) % 2 === 0 ? shade(color, 0.93) : color;
    },
  );
  // The telescope, looking out of the slit and up.
  const reach = r * 1.4;
  const wide = Math.max(0.4, r * 0.11);
  const cos = Math.cos(turn * 2 * Math.PI);
  const sin = Math.sin(turn * 2 * Math.PI);
  for (let k = r * 0.5; k <= reach; k += 0.2) {
    const tube = k > reach - 0.4 ? C.cyan : k > reach - 0.9 ? C.slate : C.white;
    for (let side = -wide; side <= wide; side += 0.2) {
      const px = x + (k * cos) / 1.2 - side * sin;
      const py = y + (k * sin) / 1.2 + side * cos;
      const tone = shade(tube, side < -wide * 0.3 ? 0.78 : 1);
      for (let up = 0; up <= wide * 2; up++) pb.point(px, py, z + k * 1.6 + up, tone);
    }
  }
}

/** An observatory on a hill of pines: a round tower under a dome that turns while work is going on. */
export const observatory: Archetype = {
  id: 'observatory',
  scaffoldAtBase: true,
  label: 'Observatory',
  palettes: PALETTES,
  cap: [4, 1],
  clearance: () => 54,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const trim = shade(m.wall, light * 0.8);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    return (u, v) => {
      const dx = u - door;
      if (dx >= -3 && dx < 3 && v <= 5) return v === 5 || dx === -3 || dx === 2 ? trim : C.dusk;
      if (v === 0 || v === FH - 1) return trim;
      if (u % 6 >= 2 && u % 6 <= 3 && v >= 2 && v <= 5) {
        return hash3(m.seed, floor * 64 + ((u / 6) | 0), face) < (m.active ? 0.8 : 0.3) ? lit : C.navy;
      }
      return wall;
    };
  },

  // The main tower is round. While a floor goes up it stands in a square scaffold.
  shape(pb, m, floor, z) {
    if (m.slot !== 0) return false;
    const r = m.w / 2;
    const x = m.x + r;
    const y = m.y + r;
    const windows = Math.max(8, Math.round(r * 2));
    const slim = m.traits.pick(K.window, 3);
    turned(
      pb,
      x,
      y,
      (k) => ({ r, z: z + k * (FH - 1) }),
      FH - 1,
      (angle, at) => {
        const v = Math.floor(at - z);
        if (v === 0) return shade(m.wall, 0.8);
        const spot = angle * windows;
        const k = spot - Math.floor(spot);
        // The door faces the front left.
        if (floor === 0 && m.door >= 0 && Math.abs(angle - 0.25) * 2 * Math.PI * r < 1.4 && v <= 5) return v === 5 ? C.white : C.dusk;
        const wide = slim === 0 ? 0.35 : slim === 1 ? 0.55 : 0.8;
        if (v >= 2 && v <= (slim === 2 ? 4 : 5) && k < wide) {
          return hash3(m.seed, floor, Math.floor(spot)) < (m.active ? 0.7 : 0.3) ? C.sand : C.navy;
        }
        return m.wall;
      },
      m,
    );
    // Only the topmost deck is ever seen.
    if (floor >= Math.floor(m.built + 1e-4) - 1) disc(pb, x, y, z + FH, r, C.concrete);
    return true;
  },

  roof(pb, m, z) {
    const t = m.traits;
    const color = DOMES[t.pick(K.roofColor, DOMES.length)];
    const ribs = t.chance(K.cornice, 0.5);
    // The dome creeps around while idle, and hunts across the sky at work.
    const spin = (t.chance(K.stack, 0.5) ? 0.27 : 0.98) + 0.07 * Math.sin(m.time * (m.active ? 0.9 : 0.12) + m.slot);
    if (m.slot === 0) {
      const r = m.w / 2;
      const x = m.x + r;
      const y = m.y + r;
      turned(pb, x, y, () => ({ r: r + 0.4, z }), 1, () => shade(m.wall, 0.9));
      disc(pb, x, y, z + 1, r + 0.4, shade(m.wall, 1.05));
      dome(pb, m, x, y, z + 1, Math.max(3, r - 1), color, spin % 1, ribs);
      return;
    }
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    pb.top(m.x, x1, m.y, y1, z, (x, y) =>
      x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1 ? m.wall : shade(m.wall, 0.82),
    );
    const r = Math.min(m.w, m.d) / 2 - 1;
    if (t.unit(K.wingRoof, m.slot) < 0.65) {
      dome(pb, m, m.x + m.w / 2, m.y + m.d / 2, z, r, color, (spin + 0.07 * m.slot) % 1, ribs);
    } else {
      // A radio dish, tipped toward the sky.
      const cx = m.x + m.w / 2;
      const cy = m.y + m.d / 2;
      for (let k = 0; k < 5; k++) pb.point(cx, cy, z + k, C.dusk);
      // From the rim inward, so that it is the hollow of the dish that is seen.
      turned(
        pb,
        cx,
        cy,
        (k) => ({ r: r * (1 - k), z: z + 5 + 4 * (1 - k) ** 2 }),
        Math.ceil(r * 5),
        (angle, at) => (at > z + 8.4 ? C.white : shade(m.active ? C.mist : C.concrete, Math.floor(angle * 8) % 2 === 0 ? 0.9 : 0.8)),
      );
      for (let k = 5; k < 14; k++) pb.point(cx, cy, z + k, k === 13 ? (m.blink ? C.red : C.dusk) : C.slate);
    }
  },

  ground(pb, s, pads) {
    const dry = s.traits.pick(K.hut, 3);
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        yard: (_x, _y, h) => {
          if (dry === 1) return h < 0.15 ? C.dirt : h > 0.92 ? C.mist : hex('#8fb06a');
          if (dry === 2) return h < 0.1 ? C.mist : h > 0.85 ? C.white : hex('#dfe8ee');
          return h < 0.08 ? C.lime : h > 0.9 ? C.teal : C.green;
        },
        walk: (_x, _y, h) => (h < 0.3 ? C.mist : C.concrete),
      },
      s.path,
    );
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.75, drawPine);
    drawCrates(pb, s.pile.x, s.pile.y);
    if (s.path !== null) drawLamp(pb, s.path.x1 + 1, s.path.y0 + 3, s.active);
  },
};
