import { type Color, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type Footing } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawHut, drawSmoke, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { turned } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);
const HALLS = coats('#dfe2e6', '#d2d6db', '#e9ebee', '#c5cad0', '#d9dde1');

// The assembly halls are pale whatever the rocket. The rocket's own colors are below.
const PALETTES = inOrder(CATALOG.launchpad.palette)({
  'white and black': HALLS,
  'white and red': HALLS,
  'orange tank': HALLS,
  silver: HALLS,
  'blue and white': HALLS,
  'yellow and black': HALLS,
  'green and white': HALLS,
  'checkered red': HALLS,
});
const WHITE = hex('#f2f2ee');
const BLACK = hex('#2f323d');
/** Body and marking of each rocket, in the order of the palettes. */
const LIVERY: [Color, Color][] = [
  [WHITE, BLACK],
  [WHITE, hex('#cf3f45')],
  [hex('#d9803c'), WHITE],
  [hex('#b4bfca'), hex('#7f8b99')],
  [hex('#3f70b8'), WHITE],
  [hex('#ecc043'), BLACK],
  [hex('#3f9a68'), WHITE],
  [WHITE, hex('#d8484e')],
];
const CHECKERED = 7;
const TOWERS = inOrder(CATALOG.launchpad.tower)({
  red: hex('#c2483f'),
  gray: hex('#8b96a4'),
  yellow: C.crane,
  white: WHITE,
  blue: hex('#4674b8'),
});
/** Width of the rocket's scaffold, in units, and the rocket inside it. */
const BODY = 5;

/** Where the service tower stands, from the corner of the rocket's scaffold: to its left, as it is seen. */
const TOWER = { x: -3, y: 4 };

const floorsOf = (m: Footing): number => Math.max(1, Math.round(m.target));

/** A launch pad: a rocket that gains a stage with every floor, the tower that serves it, and the halls it was built in. */
export const launchpad: Archetype = {
  id: 'launchpad',
  scaffoldAtBase: true,
  label: 'Launch pad',
  palettes: PALETTES,
  cap: [11, 2],
  clearance: () => 40,

  inset(m) {
    return m.slot === 0 ? (m.w - BODY) / 2 : 0;
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const seam = shade(m.wall, light * 0.88);
    const width = 2 * (face === 0 ? m.w : m.d);
    const mark = shade(LIVERY[m.traits.pick(K.palette, LIVERY.length)][1], light);
    const gate = shade(C.slate, light);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const floors = floorsOf(m);
    return (u, v) => {
      // Tall sliding doors across the middle of each hall.
      const off = Math.abs(u + 0.5 - width / 2);
      if (off < Math.min(8, width / 2 - 2) && floor * FH + v < Math.min(floors * FH - 4, 11)) {
        if (v % 4 === 3 || u % 4 === 0) return shade(gate, 0.85);
        return m.active && off < 2 ? lit : gate;
      }
      if (floor === floors - 1 && v >= 5 && v <= 6) return mark;
      return u % 4 === 0 ? seam : wall;
    };
  },

  shape(pb, m, floor, z) {
    if (m.slot !== 0) return false;
    const t = m.traits;
    const kind = t.pick(K.palette, LIVERY.length);
    const [body, mark] = LIVERY[kind];
    const floors = floorsOf(m);
    const x = m.x + m.w / 2;
    const y = m.y + m.d / 2;
    const slim = Math.ceil(floors * 0.65);
    const r = floor < slim ? 2.4 : 1.8;
    const bands = t.pick(K.window, 3);
    turned(
      pb,
      x,
      y,
      (k) => ({ r, z: z + k * (FH - 1) }),
      FH - 1,
      (angle, at) => {
        const v = Math.floor(at - z);
        if (kind === CHECKERED) return (Math.floor(angle * 8) + (floor * 2 + (v >> 2))) % 2 === 0 ? body : mark;
        // Where one stage ends and the next begins.
        if (v === 0 && floor > 0) return shade(body, 0.8);
        if (floor === 0 && v < 5) return mark;
        if (bands === 0 && floor % 3 === 2 && v >= 2 && v <= 5) return mark;
        if (bands === 1 && Math.floor(angle * 8) === 2 && floor < slim) return mark;
        if (bands === 2 && floor === slim - 1) return mark;
        return body;
      },
      m,
    );
    return true;
  },

  trim(pb, m, floor, z) {
    if (m.slot !== 0) return;
    const t = m.traits;
    const paint = TOWERS[t.pick(K.accent, TOWERS.length)];
    const [body, mark] = LIVERY[t.pick(K.palette, LIVERY.length)];
    const cx = m.x + m.w / 2;
    const cy = m.y + m.d / 2;
    const floors = floorsOf(m);

    // The service tower, with an arm to every other stage.
    const lattice = (light: number) => (u: number, v: number): number => {
      if (u === 0 || u === 3 || v === 0) return shade(paint, light);
      return (v + (u === 1 ? 0 : 2)) % 4 < 2 ? shade(paint, light * 0.8) : SKIP;
    };
    const tx = m.x + TOWER.x;
    const ty = m.y + TOWER.y;
    pb.box(tx, ty, z, 2, 2, FH, paint, lattice(L.left), lattice(L.right));
    if (floor % 2 === 1) pb.box(tx + 2, ty, z + 4, 2, 1, 2, paint, shade(paint, L.left), shade(paint, L.right));

    // Boosters strapped to the first stage, or fins.
    if (t.chance(K.stack, 0.55) && floors >= 4) {
      const last = Math.max(1, Math.floor(floors * 0.4));
      if (floor > last) return;
      for (const [dx, dy] of [[-2.2, 2.2], [2.2, 2.2], [2.2, -2.2]]) {
        const nose = floor === last;
        turned(
          pb,
          cx + dx,
          cy + dy,
          (k) => ({ r: nose ? 1.1 * Math.sqrt(1 - k) : 1.1, z: z + k * (FH - 1) }),
          nose ? 12 : FH - 1,
          (_a, at) => (nose || (floor === 0 && at - z < 3) ? mark : body),
        );
      }
    } else if (floor === 0) {
      for (let k = 0; k < 7; k++) {
        const out = (7 - k) * 0.3;
        for (let i = 0; i <= out; i += 0.4) {
          pb.point(cx - 1.7 - i, cy + 1.7 + i, z + k, shade(mark, 0.95));
          pb.point(cx + 1.7 + i, cy + 1.7 + i, z + k, shade(mark, 0.85));
          pb.point(cx + 1.7 + i, cy - 1.7 - i, z + k, shade(mark, 0.75));
        }
      }
    }
  },

  roof(pb, m, z) {
    const t = m.traits;
    const [body, mark] = LIVERY[t.pick(K.palette, LIVERY.length)];
    if (m.slot === 0) {
      const x = m.x + m.w / 2;
      const y = m.y + m.d / 2;
      // The nose: a blunt cone, or a long one with an escape tower.
      const long = t.chance(K.roof, 0.5);
      const high = long ? 11 : 8;
      const r = floorsOf(m) > Math.ceil(floorsOf(m) * 0.65) ? 1.8 : 2.4;
      turned(
        pb,
        x,
        y,
        (k) => ({ r: r * (long ? 1 - k : Math.sqrt(1 - k)), z: z + high * k }),
        high * 2,
        (_a, at) => (at > z + high * 0.6 ? mark : at - z >= 2 && at - z < 4 && long ? C.navy : body),
      );
      if (long) for (let k = 0; k < 4; k++) pb.point(x, y, z + high + k, mark);
      // The top of the service tower, with its warning light.
      const tx = m.x + TOWER.x;
      const ty = m.y + TOWER.y;
      const paint = TOWERS[t.pick(K.accent, TOWERS.length)];
      for (let k = 0; k < 9; k++) pb.point(tx + 1, ty + 1, z + k, paint);
      pb.point(tx + 1, ty + 1, z + 9, m.blink ? C.red : C.dusk);
      // Cold vapor pours off the tanks when a launch is near.
      if (m.active) {
        drawSmoke(pb, m.x + m.w, m.y + m.d, 2, m.time, true);
        drawSmoke(pb, m.x + m.w, m.y, Math.round(z / 2), m.time + 1.7, true);
      }
      return;
    }
    // A shallow vaulted roof.
    const half = m.w / 2;
    for (let i = 0; i < m.w; i++) {
      const off = (i + 0.5 - half) / half;
      const h = 1 + Math.round(4 * Math.sqrt(1 - off * off));
      pb.box(m.x + i, m.y, z, 1, m.d, h, shade(m.wall, 1.02 - off * 0.08), shade(m.wall, L.left), shade(m.wall, L.right));
    }
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    const c = s.tw / 2;
    const near = s.traits.pick(K.hut, 3);
    const field = [hex('#9aa86a'), hex('#d9c592'), hex('#6f9f62')][near];
    drawGround(pb, b, pads, {
      border: grass,
      yard: (x, y, h) => {
        // The crawler's track runs from the pad to the front edge.
        if (x >= s.tw + 1 && x < s.tw + 3) return h < 0.5 ? C.dirt : C.dirtDark;
        if (y === b.y1 - 4 && x % 4 < 2) return C.crane;
        if (y > b.y1 - 7) return C.slate;
        return h < 0.12 ? shade(field, 0.9) : h > 0.93 ? shade(field, 1.1) : field;
      },
    });
    // The pad: scorched concrete with a ring painted on it.
    pb.top(0, s.tw, 0, s.tw, 0, (x, y) => {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      if (d < 3.4) return hash3(x, y, 13) < 0.5 ? C.dusk : C.slate;
      if (Math.abs(d - Math.min(c - 1, 8)) < 0.6) return C.crane;
      return hash3(x, y, 14) < 0.15 ? shade(C.concrete, 0.88) : C.concrete;
    });
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.3, drawTree);
    drawHut(pb, s.hut.x, s.hut.y, [C.white, C.sand, C.sky][s.traits.pick(K.snow, 3)]);
    drawCrates(pb, s.pile.x, s.pile.y);
  },
};
