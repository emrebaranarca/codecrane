import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type Footing, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { islandDeliveryStrip, drawGround } from '../draw-ground';
import { drawCrates } from '../draw-props';
import { C, L } from '../palette';
import { masonry, pyramid, water, waterSide } from '../shapes';
import { K, type Traits } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);
const WHITEWASH = coats('#f1efe8', '#e6e3da', '#f6f5f0', '#dcd8cd', '#ebe8e0');

// The shaft and the keeper's houses are whitewashed; the bands give the color.
const PALETTES = inOrder(CATALOG.lighthouse.palette)({
  'red bands': WHITEWASH,
  'black bands': WHITEWASH,
  'blue bands': WHITEWASH,
  'yellow bands': WHITEWASH,
  brick: coats('#b0604a', '#a05540', '#be705a', '#924b38', '#a85a45'),
  'plain white': WHITEWASH,
  'green bands': WHITEWASH,
  'orange bands': WHITEWASH,
});
/** The color of the bands, in the order of the palettes. Two kinds have none. */
const BANDS: (Color | null)[] = [
  hex('#c8323c'),
  hex('#2c2f3b'),
  hex('#2f62b5'),
  hex('#f0c030'),
  null,
  null,
  hex('#2f9a5c'),
  hex('#ef7d2f'),
];
const BRICK = 4;
const CAPS = inOrder(CATALOG.lighthouse.roof)({
  red: hex('#b13e53'),
  black: hex('#2c2f3b'),
  green: hex('#2f7d5a'),
  blue: hex('#34539a'),
  copper: hex('#5fa58f'),
});
/** The rock of the islet, three tones each: gray, brown and dark. */
const ROCKS = [
  [hex('#8b8f98'), hex('#7c8089'), hex('#9a9ea6')],
  [hex('#8a7460'), hex('#7a6652'), hex('#9a8470')],
  [hex('#5c606b'), hex('#4f535d'), hex('#6b6f7a')],
];
const rockOf = (t: Traits): Color[] => ROCKS[t.pick(K.hut, ROCKS.length)];
/** Painted doors. */
const DOORS = [hex('#b13e53'), hex('#2f62b5'), hex('#2f7d5a'), hex('#8a5a2b'), hex('#333c57')];
/** The color of the light. */
const GLOW = [C.sand, C.white, hex('#bff0a8')];
const RAILS = [C.ink, C.white, hex('#b13e53')];
/** Width of the shaft, in units, whatever the size of the plot it stands on. */
const SHAFT = 7;
/** How far the light reaches, in units. */
const REACH = 8;
const COMPASS: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

const floorsOf = (m: Footing): number => Math.max(1, Math.round(m.target));

/** One beam of the light: a cone of dots that widens as it goes. */
function beam(pb: PixelBuffer, x: number, y: number, z: number, dx: number, dy: number): void {
  const norm = Math.hypot(dx, dy);
  for (let k = 3; k <= REACH * 2; k++) {
    const reach = (k * 0.5) / norm;
    const spread = Math.floor(k / 5);
    for (let j = -spread; j <= spread; j++) {
      // Solid down the middle, thinning out toward the edges.
      if (Math.abs(j) === spread && spread > 0 && ((k + j) & 1) !== 0) continue;
      pb.point(x + dx * reach - dy * j * 0.5, y + dy * reach + dx * j * 0.5, z, k < REACH ? C.white : C.sand);
    }
  }
}

/** A rock standing in the sea. */
function rock(pb: PixelBuffer, x: number, y: number, tall: boolean, tones: Color[]): void {
  pb.box(x, y, 0, 2, 2, 1, tones[2], shade(tones[0], L.left), shade(tones[0], L.right));
  pb.box(x, y, 1, 1, 1, tall ? 2 : 1, tones[2], shade(tones[1], L.left), shade(tones[1], L.right));
}

/** A buoy with a light that blinks. */
function buoy(pb: PixelBuffer, x: number, y: number, time: number): void {
  pb.box(x, y, 0, 1, 1, 2, C.red, shade(C.red, L.left), shade(C.red, L.right));
  pb.point(x, y, 2, C.dusk);
  pb.point(x, y, 3, time % 2 < 1 ? C.sand : C.dusk);
}

/** True where the islet's rock stands: around everything built, and under the crane. */
function onIslet(s: Scene, x: number, y: number, h: number): boolean {
  const core = { x0: -1, y0: -6, x1: s.built.x1, y1: s.built.y1 };
  const dx = Math.max(core.x0 - x, x - (core.x1 - 1), 0);
  const dy = Math.max(core.y0 - y, y - (core.y1 - 1), 0);
  // A ragged shore: the corners are cut, and the edge wanders by a cell.
  return Math.hypot(dx, dy) < 1.6 + h * 1.2;
}

/** A lighthouse on a rock in the sea. Its light turns faster while work is going on. */
export const lighthouse: Archetype = {
  id: 'lighthouse',
  scaffoldAtBase: true,
  label: 'Lighthouse',
  palettes: PALETTES,
  cap: [12, 2],
  clearance: () => 36,

  // The shaft keeps one width however large the plot: wider at the foot, slimmer near the top.
  inset(m, floor) {
    if (m.slot !== 0) return 0;
    const base = Math.max(0, Math.floor((m.w - SHAFT) / 2));
    const floors = floorsOf(m);
    if (floor === 0 && floors >= 3) return Math.max(0, base - 1);
    if (floors >= 5 && floor >= Math.ceil(floors * 0.6)) return base + 1;
    return base;
  },

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const family = t.pick(K.palette, PALETTES.length);
    const width = 2 * (face === 0 ? m.w : m.d);
    const mid = width >> 1;
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const wall =
      family === BRICK
        ? masonry(m.seed, shade(m.wall, light), shade(m.wall, light * 0.92), shade(m.wall, light * 0.72), 2, 4)
        : () => shade(m.wall, light);
    const wood = shade(DOORS[t.pick(K.accent, DOORS.length)], light);
    const foot = shade(rockOf(t)[1], light);

    if (m.slot !== 0) {
      // A keeper's house: whitewashed, with small windows and a painted door.
      const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
      return (u, v) => {
        const dx = u - door;
        if (dx >= -2 && dx < 2 && v <= 5) return v === 5 ? C.dusk : wood;
        if (u % 6 >= 2 && u % 6 <= 3 && v >= 3 && v <= 5) {
          return hash3(m.seed, floor * 64 + ((u / 6) | 0), face) < (m.active ? 0.7 : 0.3) ? lit : C.navy;
        }
        return v === 0 && floor === 0 ? foot : wall(u, v);
      };
    }

    const floors = floorsOf(m);
    const band = BANDS[family];
    const pattern = t.pick(K.window, 4);
    const paint = band === null ? null : shade(band, light);
    // Counted from the front corner, so a spiral runs unbroken around it.
    const around = (u: number): number => (face === 0 ? u - width : u);
    const banded = (u: number, v: number): boolean => {
      if (paint === null) return false;
      if (pattern === 0) return floor % 2 === 1;
      if (pattern === 1) return Math.floor((around(u) + floor * FH + v + 4096) / FH) % 2 === 0;
      // The lower half painted, the upper half left white.
      if (pattern === 3) return floor < Math.max(1, floors >> 1);
      // One broad band around the middle.
      return floor >= Math.floor(floors / 3) && floor < Math.max(Math.floor(floors / 3) + 1, Math.ceil((2 * floors) / 3));
    };

    return (u, v) => {
      if (floor === 0 && face === 0 && u >= mid - 2 && u < mid + 2 && v <= 5) return v === 5 ? C.dusk : wood;
      // A window on the stair every other floor, turning from one face to the other.
      if (floor > 0 && floor % 2 === (face === 0 ? 0 : 1) && (u === mid - 1 || u === mid) && v >= 3 && v <= 5) {
        return hash3(m.seed, floor, face) < (m.active ? 0.8 : 0.4) ? lit : C.navy;
      }
      if (floor === floors - 1 && v === FH - 1) return shade(C.dusk, light + 0.2);
      return paint !== null && banded(u, v) ? paint : wall(u, v);
    };
  },

  roof(pb, m, z) {
    const t = m.traits;
    const cap = CAPS[t.pick(K.roofColor, CAPS.length)];
    if (m.slot !== 0) {
      pyramid(pb, m.x, m.y, z, m.w, m.d, cap, 1);
      return;
    }
    const { x, y, w, d } = m;
    const iron = C.dusk;
    // The gallery: a deck around the top, behind a railing.
    pb.box(x - 1, y - 1, z, w + 2, d + 2, 1, shade(iron, 1.3), shade(iron, L.left), shade(iron, L.right));
    const bar = RAILS[t.pick(K.trim, RAILS.length)];
    const rail = (u: number, v: number): number => (v === 1 || u % 2 === 0 ? bar : SKIP);
    pb.left(x - 1, x + w + 1, y + d + 1, z + 1, z + 3, rail);
    pb.right(x + w + 1, y - 1, y + d + 1, z + 1, z + 3, rail);

    // The lantern room: glass between iron bars, lit from inside.
    const glow = GLOW[t.pick(K.glass, GLOW.length)];
    const glass = (light: number) => (u: number, v: number): Color =>
      u % 4 === 0 || v === 0 ? iron : shade(glow, light);
    pb.box(x + 1, y + 1, z + 1, w - 2, d - 2, 6, iron, glass(1), glass(0.86));
    const top = z + 7 + pyramid(pb, x, y, z + 7, w, d, cap, 2);
    const cx = x + (w >> 1);
    const cy = y + (d >> 1);
    pb.point(cx, cy, top, iron);
    pb.point(cx, cy, top + 1, iron);
    pb.point(cx, cy, top + 2, C.sand);

    // Two beams, back to back, turning.
    const step = Math.floor(m.time * (m.active ? 5 : 1.5)) % COMPASS.length;
    for (const turn of [step, (step + 4) % COMPASS.length]) {
      const [dx, dy] = COMPASS[turn];
      beam(pb, x + w / 2, y + d / 2, z + 4, dx, dy);
    }
  },

  workGround(s, x, y) {
    const b = s.bounds;
    return x >= b.x0 + 2 && x < b.x1 - 2 && y >= b.y0 + 2 && y < b.y1 - 2
      && onIslet(s, x, y, hash3(x, y, 7));
  },

  deliveryStrip: islandDeliveryStrip,

  ground(pb, s, pads) {
    const paved = (x: number, y: number): boolean =>
      pads.some((p) => x >= p.x0 && x < p.x1 && y >= p.y0 && y < p.y1);
    const sea = (x: number, y: number): Color => water(x, y, s.time);
    const tones = rockOf(s.traits);
    drawGround(
      pb,
      s.bounds,
      [],
      {
        border: sea,
        yard: (x, y, h) => {
          if (paved(x, y)) return ((x + y) & 1) === 0 ? C.concrete : shade(C.concrete, 0.92);
          if (!onIslet(s, x, y, h)) return sea(x, y);
          return h < 0.07 ? C.green : tones[h < 0.4 ? 0 : h < 0.75 ? 1 : 2];
        },
        // A boardwalk from the door, running out over the water as a jetty.
        walk: (_x, y) => shade(C.soil, y % 2 === 0 ? 1.15 : 0.95),
        side: waterSide,
      },
      s.path,
    );
  },

  props(pb, s) {
    const b = s.bounds;
    const t = s.traits;
    // The crane lifts its loads off a barge moored at the front.
    const hull = C.soilDark;
    pb.box(s.pile.x - 1, s.pile.y - 1, 0, 7, 5, 1, shade(C.soil, 1.2), shade(hull, L.left), shade(hull, L.right));
    drawCrates(pb, s.pile.x, s.pile.y);

    const spots: [number, number][] = [
      [b.x1 - 4, b.y1 - 5],
      [b.x1 - 4, b.y0 + 3],
      [b.x1 - 5, s.hut.y + 4],
      [b.x1 - 9, b.y1 - 4],
    ];
    spots.forEach(([x, y], i) => {
      const roll = t.unit(K.trees, i);
      if (i === 0 || roll < 0.55) rock(pb, x, y, t.unit(K.trees, i + 20) < 0.5, rockOf(t));
    });
    if (t.chance(K.extras, 0.7)) buoy(pb, b.x1 - 3, b.y1 - 9, s.time);
  },
};
