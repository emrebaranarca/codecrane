import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { flag, turned } from '../shapes';
import { K, type Traits } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.funfair.palette)({
  classic: coats('#e0484c', '#f2c13c', '#3f7fd0', '#48ab68', '#ee8438'),
  candy: coats('#f283b4', '#8fd8ec', '#f9e07a', '#bb92e2', '#f7a08c'),
  neon: coats('#ff4fa0', '#4ce0ee', '#b35cf5', '#f8e34a', '#5ae87c'),
  seaside: coats('#3d8fc4', '#f0dfae', '#ea7a5c', '#63c0b4', '#2f6797'),
  autumn: coats('#c9542c', '#e6a23a', '#8e3f3c', '#9c9a44', '#d97d3a'),
  mint: coats('#63bf9e', '#f5f0dc', '#ef9a86', '#4b9688', '#f3d083'),
  royal: coats('#7248b0', '#e8bc44', '#b03f68', '#3f55a8', '#9a6cd0'),
  midnight: coats('#3f4c8c', '#e8d48a', '#6470b8', '#2f3968', '#98a4dc'),
});
const TRACKS = inOrder(CATALOG.funfair.coaster)({
  red: hex('#d8404a'),
  blue: hex('#3f78cc'),
  yellow: hex('#edbb38'),
  green: hex('#3fa467'),
  purple: hex('#8d58c0'),
  white: hex('#f4f2ea'),
});
const PAVING: [Color, Color][] = [
  [hex('#e6d3b0'), hex('#dcc59e')],
  [hex('#c9cdd6'), hex('#bbc0cb')],
  [hex('#e5c0b4'), hex('#dab2a5')],
];
/** Height of a unit across, in pixels, for something that has to look round. */
const ROUND = 2.4;

const family = (t: Traits): Color[] => PALETTES[t.pick(K.palette, PALETTES.length)];
const done = (m: MassView): boolean => Math.abs(m.built - m.target) < 1e-3;

/** The wheel: its middle, its radius in units, and the height of its hub. The hub sits just above the pylon. */
function wheelOf(m: MassView): { x: number; y: number; r: number; hub: number } {
  const hub = Math.max(1, Math.round(m.target)) * FH + 8;
  return { x: m.x + m.w / 2, y: m.y + m.d / 2, r: Math.min((hub - 5) / ROUND, m.w / 2 + 4), hub };
}

/** The part of the wheel between two heights, so that it goes up floor by floor. */
function wheel(pb: PixelBuffer, m: MassView, from: number, to: number): void {
  const t = m.traits;
  const colors = family(t);
  const { x, y, r, hub } = wheelOf(m);
  const kind = t.pick(K.roof, 3);
  const cabins = 2 * Math.max(3, Math.round(r * 0.7));
  const turn = done(m) ? m.time * (m.active ? 0.45 : 0.06) : 0;
  const front = y + 2.6;
  const back = y + 0.8;
  const put = (px: number, py: number, z: number, color: Color): void => {
    if (z >= from && z < to) pb.point(px, py, z, color);
  };
  const ring = (radius: number, py: number, paint: (k: number) => Color): void => {
    const steps = Math.ceil(radius * 26);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * 2 * Math.PI;
      put(x + radius * Math.cos(a), py, hub + radius * ROUND * Math.sin(a), paint(i / steps));
    }
  };

  const steel = C.white;
  const beat = m.active ? Math.floor(m.time * 6) : 0;
  const lamp = (k: number): Color => {
    const i = Math.floor(k * cabins * 4);
    return (i + beat) % 2 === 0 ? C.white : colors[(i >> 1) % colors.length];
  };
  ring(r, back, () => shade(steel, 0.62));
  ring(r, front, kind === 2 ? (k) => colors[Math.floor(k * 10) % colors.length] : lamp);
  ring(r - 0.5, front, () => colors[0]);
  if (r > 5) ring(r * 0.55, front, () => (kind === 1 ? colors[1] : shade(steel, 0.85)));

  for (let i = 0; i < cabins; i++) {
    const a = turn + (i / cabins) * 2 * Math.PI;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // Spokes, or a star of them in color.
    for (let k = 0; k <= r; k += 0.2) {
      const tone = kind === 1 ? colors[i % 2] : kind === 2 ? colors[i % colors.length] : shade(steel, 0.88);
      put(x + k * cos, front, hub + k * ROUND * sin, tone);
      if (i % 2 === 0) put(x + k * cos, back, hub + k * ROUND * sin, shade(steel, 0.58));
    }
    // A cabin hangs level wherever the wheel has taken it.
    const cx = x + r * cos;
    const cz = Math.round(hub + r * ROUND * sin) - 4;
    if (cz < from || cz >= to) continue;
    const color = colors[i % colors.length];
    const big = r > 6 ? 2 : 1.5;
    pb.box(
      Math.round((cx - big / 2) * 2) / 2,
      y + 2,
      cz,
      big,
      2,
      5,
      shade(color, 1.1),
      (_u, v) => (v === 2 || v === 3 ? (m.active ? C.sand : C.navy) : shade(color, L.left)),
      (_u, v) => (v === 2 || v === 3 ? (m.active ? C.sand : C.navy) : shade(color, L.right)),
    );
  }
}

/** A tent roof in stripes, swooping up to a flag. */
function canopy(pb: PixelBuffer, m: MassView, x: number, y: number, z: number, r: number, high: number, a: Color, b: Color): void {
  const stripes = 2 * Math.max(4, Math.round(r * 1.3));
  turned(
    pb,
    x,
    y,
    (k) => ({ r: (r + 0.4) * (1 - k) ** 1.25, z: z + high * k }),
    Math.ceil(r * 3 + high),
    (angle) => (Math.floor(angle * stripes) % 2 === 0 ? a : b),
  );
  // A scalloped edge.
  turned(
    pb,
    x,
    y,
    (k) => ({ r: r + 0.4, z: z - 2 + 2 * k }),
    2,
    (angle, at) => (Math.floor(angle * stripes) % 2 === 0 ? (at < z - 1 ? b : a) : at < z - 1 ? a : b),
  );
  flag(pb, x, y, z + high - 1, a, m.time, 6);
}

const RIDES = ['carousel', 'tent', 'games'] as const;
type Ride = (typeof RIDES)[number];

function rideOf(m: MassView): Ride {
  return RIDES[(m.slot + m.traits.pick(K.wingRoof, RIDES.length)) % RIDES.length];
}

/** Round rides fill a wing side by side: their middles, and the radius of each. */
function rounds(m: MassView): { r: number; at: [number, number][] } {
  const short = Math.min(m.w, m.d);
  const long = Math.max(m.w, m.d);
  const n = Math.max(1, Math.floor(long / short));
  const r = Math.min(long / n, short + 1) / 2;
  const at = Array.from({ length: n }, (_, i): [number, number] => {
    const along = (long * (i + 0.5)) / n;
    return m.w >= m.d ? [m.x + along, m.y + m.d / 2] : [m.x + m.w / 2, m.y + along];
  });
  return { r, at };
}

/** Horses going around under the canopy, up and down on their poles. */
function carousel(pb: PixelBuffer, m: MassView, x: number, y: number, r: number, z: number): void {
  const colors = family(m.traits);
  turned(pb, x, y, (k) => ({ r: k < 0.3 ? r : (r * (1 - k)) / 0.7, z: z + Math.min(1, k / 0.3) * 1.5 }), Math.ceil(r * 6), () => C.sand);
  // The drum in the middle, with mirrors.
  turned(
    pb,
    x,
    y,
    (k) => ({ r: r * 0.4, z: z + 1 + k * (FH + 3) }),
    FH + 3,
    (angle, at) => (at > z + FH - 1 || at < z + 3 ? colors[m.slot % colors.length] : Math.floor(angle * 12) % 2 === 0 ? C.sky : C.white),
    m,
  );
  const horses = Math.max(6, Math.round(r * 2.4));
  const turn = m.time * (m.active ? 0.9 : 0.05);
  for (let i = 0; i < horses; i++) {
    const a = turn + (i / horses) * 2 * Math.PI;
    const px = x + r * 0.8 * Math.cos(a);
    const py = y + r * 0.8 * Math.sin(a);
    for (let k = 1; k < FH + 5; k++) pb.point(px, py, z + k, C.crane);
    const lift = 3 + Math.round(1 + Math.sin(a * 3 + (m.active ? m.time * 3 : 0)));
    const coat = i % 2 === 0 ? C.white : colors[i % colors.length];
    for (const step of [-0.12, 0, 0.12]) {
      const hx = x + r * 0.84 * Math.cos(a + step);
      const hy = y + r * 0.84 * Math.sin(a + step);
      pb.point(hx, hy, z + lift, coat);
      pb.point(hx, hy, z + lift + 1, coat);
      if (step > 0) pb.point(hx, hy, z + lift + 2, coat);
    }
  }
}

interface Spot {
  x: number;
  y: number;
  z: number;
}

/** The coaster's track, a closed loop along the right and front edges, one spot every half unit or so. */
function track(s: Scene): Spot[] {
  const b = s.bounds;
  const t = s.traits;
  const x1 = b.x1 - 2;
  const y1 = b.y1 - 2;
  const x2 = x1 - 4;
  const y2 = y1 - 4;
  const end = b.y0 + 2;
  const start = Math.min(x2 - 4, Math.max(8, (s.path?.x1 ?? 0) + 3));
  const corners: [number, number][] = [
    [start, y1],
    [x1, y1],
    [x1, end],
    [x2, end],
    [x2, y2],
    [start, y2],
  ];
  const flat: [number, number][] = [];
  corners.forEach(([x, y], i) => {
    const prev = corners[(i + corners.length - 1) % corners.length];
    const next = corners[(i + 1) % corners.length];
    const toward = (to: [number, number]): [number, number] => {
      const far = Math.hypot(to[0] - x, to[1] - y);
      return [x + ((to[0] - x) * 1.9) / far, y + ((to[1] - y) * 1.9) / far];
    };
    const a = toward(prev);
    const c = toward(next);
    // A rounded corner, then the straight to the next one.
    for (let k = 0; k <= 1; k += 0.2) {
      const q = 1 - k;
      flat.push([q * q * a[0] + 2 * q * k * x + k * k * c[0], q * q * a[1] + 2 * q * k * y + k * k * c[1]]);
    }
    const far = Math.hypot(next[0] - x, next[1] - y);
    for (let d = 2.3; d < far - 1.9; d += 0.4) {
      flat.push([x + ((next[0] - x) * d) / far, y + ((next[1] - y) * d) / far]);
    }
  });
  // High at the far end, where there is nothing behind it to hide; low in front, with hills between.
  const long = Math.max(1, y1 - end);
  const peak = 24 + 4 * t.pick(K.stack, 3);
  const bumps = 1.5 + t.pick(K.cornice, 3) * 0.5;
  return flat.map(([x, y]) => {
    const up = Math.max(0, (y1 - 5 - y) / long);
    const hill = (1 - Math.cos(up * 2 * Math.PI * bumps)) * 3.5 * (x > x1 - 2 ? 1 : 0.5);
    const wave = y > y1 - 5 ? 1.5 * (1 - Math.cos((x - start) * 0.75)) : 0;
    return { x, y, z: Math.round(5 + peak * up ** 1.5 + hill + wave) };
  });
}

function coaster(pb: PixelBuffer, s: Scene): void {
  const spots = track(s);
  const n = spots.length;
  const color = TRACKS[s.traits.pick(K.accent, TRACKS.length)];
  let since = 0;
  spots.forEach((p, i) => {
    const q = spots[(i + 1) % n];
    const far = Math.hypot(q.x - p.x, q.y - p.y);
    const steps = Math.max(2, Math.ceil(far * 4 + Math.abs(q.z - p.z)));
    for (let k = 0; k < steps; k++) {
      const x = p.x + ((q.x - p.x) * k) / steps;
      const y = p.y + ((q.y - p.y) * k) / steps;
      const z = p.z + ((q.z - p.z) * k) / steps;
      pb.point(x, y, z, color);
      pb.point(x, y, z - 1, shade(color, 0.7));
    }
    since += far;
    if (since < 2.6) return;
    since = 0;
    for (let z = 0; z < p.z - 1; z++) pb.point(p.x, p.y, z, z % 6 === 5 ? C.dusk : C.slate);
  });

  // The train: slow over the top, fast at the bottom. It waits in front while nobody is at work.
  const top = Math.max(...spots.map((p) => p.z));
  const took = spots.map((p) => 1 / Math.sqrt(top - p.z + 5));
  const lap = took.reduce((a, b) => a + b, 0);
  let left = s.active ? ((s.time / 7) % 1) * lap : 0;
  let at = 0;
  while (at < n - 1 && left > took[at]) left -= took[at++];
  const colors = family(s.traits);
  for (let car = 0; car < 4; car++) {
    const p = spots[(((at + 18 - car * 6) % n) + n) % n];
    const body = car === 0 ? colors[0] : colors[1 + (car % (colors.length - 1))];
// Point by point: a box only stands on whole units, and the train runs between them.
    for (let dx = -0.9; dx <= 0.9; dx += 0.3) {
      for (let dy = -0.9; dy <= 0.9; dy += 0.3) {
        for (let dz = 1; dz <= 4; dz++) {
          const light = dz === 4 ? 1.1 : dy > dx ? L.left : L.right + 0.1;
          const rider = dz === 4 && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5;
          pb.point(p.x + dx, p.y + dy, p.z + dz, rider && s.active ? C.ink : shade(body, light));
        }
      }
    }
  }
}

/** A fun fair: a Ferris wheel that goes up floor by floor, rides and tents around it, and a roller coaster along the edge. */
export const funfair: Archetype = {
  id: 'funfair',
  scaffoldAtBase: true,
  scaffoldInFront: true,
  label: 'Fun fair',
  palettes: PALETTES,
  cap: [5, 1],
  // The wheel stands as high over its hub as the hub over the ground.
  clearance: (floors) => floors * FH + 24,

  inset(m) {
    return m.slot === 0 ? Math.max(0, Math.ceil((m.w - 4) / 2)) : 0;
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const colors = family(m.traits);
    if (m.slot === 0) {
      // The pylon that carries the wheel.
      const body = shade(m.wall, light);
      return (_u, v) => (v === 0 ? shade(C.white, light) : v === 4 && floor % 2 === 1 ? shade(colors[1], light) : body);
    }
    // Game booths: a striped awning over a counter full of prizes.
    const cloth = shade(m.wall, light);
    const white = shade(C.white, light);
    return (u, v) => {
      if (v >= 6) return (u >> 1) % 2 === 0 ? cloth : white;
      if (u % 8 === 0) return white;
      if (v <= 1) return shade(colors[(u >> 3) % colors.length], light * 0.9);
      if (v === 2 || hash3(m.seed, u, v + face * 9) < 0.3) return shade(colors[Math.floor(hash3(m.seed, u, v) * colors.length)], light + 0.15);
      return m.active ? C.sand : C.dusk;
    };
  },

  shape(pb, m, _floor, z) {
    if (m.slot === 0) return false;
    const ride = rideOf(m);
    if (ride === 'games') return false;
    const { r, at } = rounds(m);
    if (ride === 'carousel') {
      for (const [x, y] of at) carousel(pb, m, x, y, r, z);
      return true;
    }
    const stripes = 2 * Math.max(4, Math.round(r * 1.3));
    for (const [x, y] of at) {
      turned(
        pb,
        x,
        y,
        (k) => ({ r, z: z + k * FH }),
        FH,
        (angle, up) => {
          // The way in, held open.
          if (Math.abs(angle - 0.13) * 2 * Math.PI * r < 1 && up < z + 6) return m.active ? C.sand : C.ink;
          return Math.floor(angle * stripes) % 2 === 0 ? m.wall : C.white;
        },
        m,
      );
    }
    return true;
  },

  trim(pb, m, _floor, z) {
    // m is set in here; the wheel needs the whole footprint.
    if (m.slot === 0) wheel(pb, whole(m), z, z + FH);
  },

  roof(pb, m, z) {
    const colors = family(m.traits);
    if (m.slot === 0) {
      const all = whole(m);
      const { x, y, hub } = wheelOf(all);
      pb.box(x - 1.5, y - 1.5, z, 3, 3, hub - z + 2, m.wall, shade(m.wall, L.left), shade(m.wall, L.right));
      // The hub, in front of everything.
      pb.box(x - 1, y + 2, hub - 2, 2, 1.5, 4, colors[1], shade(colors[1], 1), shade(colors[1], L.right));
      wheel(pb, all, z, Infinity);
      return;
    }
    const ride = rideOf(m);
    const cloth = m.wall;
    if (ride !== 'games') {
      const { r, at } = rounds(m);
      const lift = ride === 'carousel' ? 4 : 0;
      for (const [x, y] of at) canopy(pb, m, x, y, z + lift, r, Math.round(r * (ride === 'tent' ? 2.8 : 2)), cloth, C.white);
      return;
    }
    // A ridge tent over the booths, striped across.
    for (let k = 0; 2 * k < Math.min(m.w, m.d); k++) {
      const x = m.x + k;
      const y = m.y + k;
      const w = m.w - 2 * k;
      const d = m.d - 2 * k;
      const long = m.w >= m.d;
      const stripe = (i: number): Color => ((i >> 1) % 2 === 0 ? cloth : C.white);
      pb.box(
        x,
        y,
        z + 2 * k,
        w,
        d,
        2,
        (cx, cy) => stripe(long ? cx - m.x : cy - m.y),
        (u) => shade(long ? stripe((u >> 1) + k) : cloth, L.left),
        (u) => shade(long ? cloth : stripe(m.d - 1 - k - (u >> 1)), L.right),
      );
    }
  },

  ground(pb, s, pads) {
    const [a, b] = PAVING[s.traits.pick(K.hut, PAVING.length)];
    const confetti = family(s.traits);
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        yard: (x, y, h) => {
          if (h > 0.965) return confetti[Math.floor(h * 1000) % confetti.length];
          return ((x >> 1) + (y >> 1)) % 2 === 0 ? a : b;
        },
        walk: (_x, y) => (y % 2 === 0 ? confetti[0] : C.white),
      },
      s.path,
    );
  },

  props(pb, s) {
    const t = s.traits;
    const b = s.bounds;
    coaster(pb, s);
    drawCrates(pb, s.pile.x, s.pile.y);
    drawTree(pb, b.x0, b.y1 - 5);
    if (t.chance(K.trees, 0.5)) drawTree(pb, b.x0, b.y0 + 2);
    if (s.path === null) return;
    // The gate.
    const colors = family(t);
    const y = b.y1 - 4;
    const { x0, x1 } = s.path;
    for (const x of [x0 - 1, x1]) pb.box(x, y, 0, 1, 1, 11, colors[1], shade(colors[1], L.left), shade(colors[1], L.right));
    const sign = (u: number, v: number): Color =>
      v === 0 || v === 4 ? ((u + (s.active ? Math.floor(s.time * 8) : 0)) % 2 === 0 ? C.white : C.crane) : hash3(t.seed, u, 2) < 0.6 && v === 2 ? C.white : colors[0];
    pb.box(x0 - 1, y, 11, x1 - x0 + 2, 1, 5, colors[0], sign, shade(colors[0], L.right));
  },
};

/** The footprint before the pylon was set in. The layout keeps the main building square, with its back corner at the origin. */
function whole(m: MassView): MassView {
  const side = 2 * m.x + m.w;
  return { ...m, x: 0, y: 0, w: side, d: side };
}
