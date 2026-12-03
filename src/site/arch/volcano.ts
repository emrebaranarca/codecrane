import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type Footing, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { islandDeliveryStrip, SOIL, drawGround } from '../draw-ground';
import { drawBricks, drawBush, drawCrates, drawLamp, drawSmoke } from '../draw-props';
import { C, L } from '../palette';
import { disc, pyramid, turned, water, waterSide } from '../shapes';
import { K, type Traits } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.volcano.palette)({
  basalt: coats('#3f4452', '#353946', '#4a5060', '#2b2f3a', '#3a3e4c'),
  obsidian: coats('#262b3d', '#1e2232', '#30364a', '#171a27', '#2b3043'),
  scoria: coats('#623f3f', '#553535', '#6f4a4a', '#482b2b', '#5b3a3a'),
  ash: coats('#6f7686', '#626978', '#7c8393', '#555b69', '#686f7f'),
  pumice: coats('#9c9388', '#8e857a', '#aaa095', '#80776c', '#958c81'),
  tuff: coats('#8a6a4f', '#7b5e44', '#987659', '#6d513a', '#82644a'),
  slate: coats('#4d5f78', '#43536b', '#586b86', '#38475d', '#485972'),
  'mossy stone': coats('#516054', '#465449', '#5d6d60', '#3b483e', '#4c5a4f'),
});

interface Magma {
  core: Color;
  mid: Color;
  crust: Color;
}

const LAVAS: Magma[] = inOrder(CATALOG.volcano.lava)({
  orange: { core: C.sand, mid: C.orange, crust: C.red },
  blue: { core: C.white, mid: C.cyan, crust: C.blue },
  green: { core: C.sand, mid: C.lime, crust: C.green },
  violet: { core: hex('#f7c6ff'), mid: hex('#b85cf6'), crust: hex('#6d28d9') },
  gold: { core: C.white, mid: C.sand, crust: C.orange },
});

const ISLANDS = inOrder(CATALOG.volcano.island)({
  tropical: 0,
  'dark rock': 1,
  atoll: 2,
  'ash field': 3,
});

interface Stream {
  base: number;
  width: number;
  phase: number;
}

const magmaOf = (t: Traits): Magma => LAVAS[t.pick(K.accent, LAVAS.length)];
const islandOf = (t: Traits): number => ISLANDS[t.pick(K.hut, ISLANDS.length)];
const floorsOf = (m: Footing): number => Math.max(1, Math.round(m.target));

/** Cone radius in units at normalized height h in [0, 1] for a full footprint width. */
function coneRadius(full: number, h: number): number {
  const clamped = Math.max(0, Math.min(1, h));
  return (full / 2) * (1 - 0.58 * clamped ** 0.8);
}

/** Whole-unit inset for a given full footprint width and floor. */
function coneInset(full: number, floor: number, floors: number): number {
  return Math.max(0, Math.round(full / 2 - coneRadius(full, floor / floors)));
}

/** Recover the full footprint width from a MassView that has already been inset for `floor`. */
function fullWidthOf(m: Footing, floor: number): number {
  const floors = floorsOf(m);
  for (let full = m.w; full <= m.w + 20; full += 2) {
    if (full - 2 * coneInset(full, floor, floors) === m.w) return full;
  }
  return m.w + 2 * coneInset(m.w, floor, floors);
}

/** Shortest angular difference on a unit circle [0, 1). */
function angDiff(a: number, b: number): number {
  return Math.abs(((a - b + 1.5) % 1) - 0.5);
}

/** Lava channels flowing down the visible front of the cone. */
function streamsOf(seed: number, t: Traits): Stream[] {
  const variant = t.pick(K.trim, 3);
  const streams: Stream[] = [{ base: 0.125, width: 1.3, phase: hash3(seed, 1, 41) * 6.28 }];
  if (variant !== 2) streams.push({ base: 0.02, width: 0.8, phase: hash3(seed, 2, 41) * 6.28 });
  if (variant !== 1) streams.push({ base: 0.26, width: 0.8, phase: hash3(seed, 3, 41) * 6.28 });
  return streams;
}

/** A tropical palm tree on a 3 x 3 footprint. */
function drawPalm(pb: PixelBuffer, x: number, y: number, seed: number): void {
  const lean = hash3(x, y, seed) < 0.5 ? 0.5 : -0.5;
  for (let z = 0; z < 7; z++) {
    const t = z / 6;
    const tone = z % 2 === 0 ? C.soil : C.soilDark;
    pb.point(x + 1 + lean * t, y + 1 - lean * t * 0.5, z, tone);
    pb.point(x + 1.4 + lean * t, y + 1 - lean * t * 0.5, z, shade(tone, L.right));
  }
  const cx = x + 1 + lean;
  const cy = y + 1 - lean * 0.5;
  pb.point(cx, cy, 6, C.soilDark);
  pb.point(cx + 0.5, cy + 0.5, 6, C.soilDark);
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7]];
  for (const [dx, dy] of dirs) {
    for (let k = 0; k <= 3; k++) {
      const dz = k === 0 ? 7 : k < 3 ? 8 : 7;
      const c = k === 1 ? C.lime : k === 2 ? C.leaf : C.green;
      pb.point(cx + dx * k * 0.45, cy + dy * k * 0.45, dz, c);
    }
  }
}

/** A volcanic boulder, 2 x 2 units. */
function drawBoulder(pb: PixelBuffer, x: number, y: number, base: Color): void {
  pb.box(x, y, 0, 2, 2, 2, shade(base, 1.05), shade(base, L.left), shade(base, L.right));
  pb.box(x, y, 2, 1, 1, 1, shade(base, 1.15), shade(base, L.left), shade(base, L.right));
}

/** Distance from cell (x, y) to the island core holding the buildings, crane, hut and pile. */
function shoreDist(s: Scene, x: number, y: number): number {
  const rects = [
    { x0: s.built.x0 - 1, y0: s.built.y0 - 1, x1: s.built.x1 + 1, y1: s.built.y1 + 1 },
    { x0: -1, y0: -7, x1: 4, y1: 1 },
    { x0: s.hut.x - 1, y0: s.hut.y - 1, x1: s.hut.x + 4, y1: s.hut.y + 7 },
    { x0: s.pile.x - 1, y0: s.pile.y - 1, x1: s.pile.x + 6, y1: s.pile.y + 5 },
  ];
  let best = Infinity;
  for (const r of rects) {
    const dx = Math.max(r.x0 - x, x - (r.x1 - 1), 0);
    const dy = Math.max(r.y0 - y, y - (r.y1 - 1), 0);
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}

/** A secret laboratory inside a round volcanic cone with flowing magma streams and a glowing crater. */
export const volcano: Archetype = {
  id: 'volcano',
  scaffoldAtBase: true,
  label: 'Volcano lab',
  palettes: PALETTES,
  cap: [5, 1],
  clearance: () => 28,

  inset(m, floor) {
    if (m.slot !== 0) return 0;
    return coneInset(m.w, floor, floorsOf(m));
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const rock = shade(m.wall, light);
    const rockDark = shade(m.wall, light * 0.8);
    const steel = shade(C.dusk, light);
    const magma = magmaOf(m.traits);
    const litGlow = shade(C.sand, face === 0 ? 1 : 0.88);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;

    // Laboratory bunkers and dome bases on the slopes (and temporary scaffold walls on slot 0).
    return (u, v) => {
      const dx = u - door;
      if (dx >= -2 && dx < 2 && v <= 5) {
        if (v === 5 || dx === -2 || dx === 1) return steel;
        return v === 3 && dx === 0 ? (m.active ? magma.mid : C.slate) : C.ink;
      }
      if (v === 0 || v === FH - 1) return rockDark;
      if (u % 6 === 0) return steel;
      if (u % 6 >= 2 && u % 6 <= 4 && v >= 3 && v <= 4) {
        return hash3(m.seed, floor * 32 + ((u / 6) | 0) + m.lightTick, face) < (m.active ? 0.78 : 0.2)
          ? litGlow
          : C.ink;
      }
      return hash3(m.seed + floor, u >> 1, v >> 1) < 0.2 ? rockDark : rock;
    };
  },

  shape(pb, m, floor, z) {
    if (m.slot !== 0) return false;
    const t = m.traits;
    const floors = floorsOf(m);
    const totalH = floors * FH;
    const full = fullWidthOf(m, floor);
    const cx = m.x + m.w / 2;
    const cy = m.y + m.d / 2;
    const magma = magmaOf(t);
    const streams = streamsOf(m.seed, t);
    const hatchAngle = 0.19;
    const hatchZ = Math.max(4, Math.round(totalH * 0.34));
    const hatchR = Math.min(1.45, Math.max(0.95, full * 0.085));

    turned(
      pb,
      cx,
      cy,
      (k) => ({ r: coneRadius(full, (floor + k) / floors), z: z + k * FH }),
      2 * FH,
      (angle, at) => {
        const r = coneRadius(full, at / totalH);

        // 1. Lava streams meandering down the slopes.
        let nearStream = false;
        for (const st of streams) {
          const center = st.base + 0.018 * Math.sin(at / 6 + st.phase);
          const dist = angDiff(angle, center) * 2 * Math.PI * r;
          if (dist < st.width * 0.5 + 0.32) nearStream = true;
          if (dist < st.width * 0.5) {
            if (!m.active) {
              return hash3(m.seed, Math.floor(at), Math.floor(angle * 40)) < 0.16 ? magma.mid : magma.crust;
            }
            const band = Math.sin(at * 0.85 + m.time * 6 + st.phase);
            if (dist < st.width * 0.26) return band > -0.15 ? magma.core : magma.mid;
            return band > 0.3 ? magma.core : magma.mid;
          }
          if (dist < st.width * 0.5 + 0.32) {
            return m.active ? magma.crust : C.ink;
          }
        }

        // 2. Large round lit hatch on the front at about a third of the height.
        const hDu = angDiff(angle, hatchAngle) * 2 * Math.PI * r;
        const hDv = (at - hatchZ) / 2.4;
        const hDist = Math.hypot(hDu, hDv);
        if (hDist <= hatchR) {
          if (hDist > hatchR - 0.32) {
            return Math.floor(angle * 36) % 2 === 0 ? C.slate : C.dusk;
          }
          if (!m.active) return hDist < hatchR * 0.45 ? shade(C.sand, 0.55) : C.navy;
          return hDist < hatchR * 0.45 ? C.white : C.sand;
        }

        // 3. Sparse clusters of small lit windows dug into the visible rock.
        const visibleFront = angDiff(angle, 0.125) < 0.21;
        if (visibleFront && !nearStream && hDist > hatchR + 0.6 && at > 2 && at < totalH - 3) {
          const cAng = Math.floor(angle * 15);
          const cRow = Math.floor(at / 6);
          if (hash3(m.seed, cAng, cRow + 51) < 0.22) {
            const sub = Math.floor(angle * 45) % 3;
            const lv = Math.floor(at) % 6;
            if ((sub === 0 || sub === 2) && (lv === 2 || lv === 3)) {
              const on = hash3(m.seed, cAng * 13 + sub + m.lightTick, cRow) < (m.active ? 0.8 : 0.2);
              return on ? C.sand : C.ink;
            }
          }
        }

        // 4. Volcanic rock: vertical gullies, lighter ledges, and multi-pixel tone patches.
        const gullyShift = 0.006 * Math.sin(at * 0.35);
        const gully = hash3(m.seed, Math.floor(((angle + gullyShift + 1) % 1) * 26), 19) < 0.24;
        const zRow = Math.floor(at);
        const ledge = zRow % 5 === 0 && hash3(m.seed, zRow, Math.floor(angle * 16)) < 0.45;
        const patch = hash3(m.seed, Math.floor(angle * 18) + Math.floor(at / 3) * 7, Math.floor(at / 3));

        if (gully) return shade(m.wall, 0.74);
        if (ledge) return shade(m.wall, 1.18);
        if (patch < 0.28) return shade(m.wall, 0.85);
        if (patch > 0.74) return shade(m.wall, 1.1);
        return m.wall;
      },
      m,
    );

    // Close the topmost finished floor while the mountain is still being built.
    if (floor >= Math.floor(m.built + 1e-4) - 1) {
      disc(pb, cx, cy, z + FH, coneRadius(full, (floor + 1) / floors), shade(m.wall, 0.68));
    }

    // Pool magma where streams reach the foot of the volcano.
    if (floor === 0) {
      const rFoot = coneRadius(full, 0) + 0.35;
      const pool = m.active ? magma.mid : magma.crust;
      for (const st of streams) {
        const a = (st.base + 0.018 * Math.sin(st.phase)) * 2 * Math.PI;
        disc(pb, cx + rFoot * Math.cos(a), cy + rFoot * Math.sin(a), 0, st.width * 0.55, pool);
      }
    }
    return true;
  },

  roof(pb, m, z) {
    const t = m.traits;
    const magma = magmaOf(t);

    if (m.slot !== 0) {
      const deck = shade(C.slate, 0.9);
      pb.top(m.x, m.x + m.w, m.y, m.y + m.d, z, (x, y) =>
        x === m.x || y === m.y ? shade(deck, 0.85) : deck,
      );
      const variant = (m.slot + t.pick(K.wingRoof, 3)) % 3;
      const cx = m.x + m.w / 2;
      const cy = m.y + m.d / 2;
      const r = Math.max(2, Math.min(m.w, m.d) / 2 - 1);

      if (variant === 0) {
        const high = r * 2.1;
        turned(
          pb,
          cx,
          cy,
          (k) => ({ r: r * Math.cos((k * Math.PI) / 2), z: z + high * Math.sin((k * Math.PI) / 2) }),
          Math.ceil(r * 5),
          (angle, at) => {
            if (at < z + 1) return C.dusk;
            const rib = Math.floor(angle * 12) % 3 === 0;
            if (rib && at > z + 2 && at < z + high * 0.72) return m.active ? magma.mid : C.slate;
            return Math.floor(angle * 12) % 2 === 0 ? C.concrete : C.mist;
          },
        );
        for (let k = 0; k < 4; k++) {
          pb.point(cx, cy, z + Math.ceil(high) + k, k === 3 && m.blink ? magma.core : C.dusk);
        }
      } else if (variant === 1) {
        const topZ = z + pyramid(pb, m.x + 1, m.y + 1, z, m.w - 2, m.d - 2, C.slate, 2);
        const vent = m.active ? magma.mid : C.dusk;
        pb.box(Math.floor(cx) - 1, Math.floor(cy) - 1, topZ, 2, 2, 2, vent, shade(vent, L.left), shade(vent, L.right));
      } else {
        const high = Math.max(4, Math.round(r * 1.5));
        turned(
          pb,
          cx,
          cy,
          (k) => ({ r: r * (1 - 0.25 * k), z: z + k * high }),
          high,
          (_a, at) => (Math.floor(at - z) % 3 === 0 ? C.dusk : C.concrete),
        );
        pb.box(m.x + 1, m.y + 1, z, 2, 2, high + 3, C.dusk, shade(C.dusk, L.left), shade(C.dusk, L.right));
        if (m.active) drawSmoke(pb, m.x + 1.5, m.y + 1.5, z + high + 3, m.time + m.slot, false);
      }
      return;
    }

    // Round volcanic crater at the summit.
    const floors = floorsOf(m);
    const full = fullWidthOf(m, floors - 1);
    const cx = m.x + m.w / 2;
    const cy = m.y + m.d / 2;
    const rTop = coneRadius(full, 1);
    const rLake = Math.max(0.8, rTop - 0.85);
    const streams = streamsOf(m.seed, t);
    const notchAngles = streams.map((st) => (st.base + 0.018 * Math.sin(z / 6 + st.phase) + 1) % 1);
    const isNotch = (angle: number): boolean =>
      notchAngles.some((na) => angDiff(angle, na) * 2 * Math.PI * rTop < 0.72);

    // Seal crater base.
    disc(pb, cx, cy, z, rTop, shade(m.wall, 0.7));

    // Round lava lake sitting 2 to 3 pixels below the rim.
    turned(
      pb,
      cx,
      cy,
      (k) => ({ r: rLake * (1 - k), z: z + 1 }),
      Math.max(4, Math.ceil(rLake * 5)),
      (angle, _at) => {
        if (!m.active) {
          return hash3(m.seed, Math.floor(angle * 18), 83) < 0.25 ? magma.crust : C.ink;
        }
        const wave = Math.sin(m.time * 4 + angle * 12 + hash3(m.seed, Math.floor(angle * 12), 84) * 5);
        return wave > 0.15 ? magma.core : magma.mid;
      },
    );

    // Bubbling lava in the active lake.
    if (m.active) {
      const tick = Math.floor(m.time * 3);
      const count = Math.max(1, Math.min(4, Math.floor(rLake)));
      for (let i = 0; i < count; i++) {
        const ba = hash3(m.seed, tick + i, 91) * 2 * Math.PI;
        const br = hash3(m.seed, tick + i, 92) * rLake * 0.7;
        pb.point(cx + br * Math.cos(ba), cy + br * Math.sin(ba), z + 2, magma.core);
      }
    }

    // Uneven round rock rim (2-3 px higher than the lava) with lower magma spillway notches.
    const rimSteps = Math.max(24, Math.ceil(rTop * 28));
    for (let j = 0; j < rimSteps; j++) {
      const angle = j / rimSteps;
      const cos = Math.cos(angle * 2 * Math.PI);
      const sin = Math.sin(angle * 2 * Math.PI);
      const side = (L.left + L.right) / 2 + ((L.left - L.right) / 2) * Math.max(-1, Math.min(1, (sin - cos) * 1.1));
      const notch = isNotch(angle);
      const peak = notch ? 1 : 3 + (hash3(m.seed, Math.floor(angle * 20), 77) < 0.45 ? 1 : 0);
      for (let rr = rLake; rr <= rTop + 0.1; rr += 0.22) {
        for (let h = 1; h <= peak; h++) {
          const rockTone = hash3(m.seed, Math.floor(angle * 16), h) < 0.35 ? shade(m.wall, 0.86) : m.wall;
          const color = notch ? (m.active ? magma.mid : magma.crust) : shade(rockTone, side);
          pb.point(cx + rr * cos, cy + rr * sin, z + h, color);
        }
      }
    }

    // Asleep, the mountain only glows.
    if (m.active) drawSmoke(pb, cx, cy, z + 2, m.time, true);
  },

  workGround(s, x, y) {
    const kind = islandOf(s.traits);
    if (kind === 3) return true;
    const b = s.bounds;
    if (x < b.x0 + 2 || x >= b.x1 - 2 || y < b.y0 + 2 || y >= b.y1 - 2) return false;
    const h = hash3(x, y, 7);
    const limit = kind === 2 ? 2.1 + h * 0.9 : (kind === 1 ? 2.2 : 2.5) + h * 1.1;
    return shoreDist(s, x, y) < limit;
  },

  deliveryStrip(s) {
    if (islandOf(s.traits) !== 3) return islandDeliveryStrip(s);
  },

  ground(pb, s, pads) {
    const kind = islandOf(s.traits);
    const rock = PALETTES[s.traits.pick(K.palette, PALETTES.length)][0];
    // The square plots under the round cone are bare rock, not concrete.
    const bed = (x: number, y: number): Color => shade(rock, hash3(x, y, 7) < 0.25 ? 0.7 : 0.82);
    const paved = (x: number, y: number): boolean =>
      pads.some((p) => x >= p.x0 && x < p.x1 && y >= p.y0 && y < p.y1);

    if (kind === 3) {
      const ashDark = shade(rock, 0.72);
      const ashLight = shade(rock, 0.95);
      drawGround(
        pb,
        s.bounds,
        [],
        {
          border: (_x, _y, h) => (h < 0.2 ? C.dusk : ashDark),
          yard: (x, y, h) => (paved(x, y) ? bed(x, y) : h < 0.14 ? C.ink : h > 0.86 ? ashLight : ashDark),
          walk: (_x, _y, h) => (h < 0.25 ? C.slate : C.dusk),
          side: (light) => (u, v) =>
            v === SOIL - 1 ? shade(ashLight, light) : shade(hash3(u, v, 5) > 0.85 ? C.ink : ashDark, light),
        },
        s.path,
      );
      return;
    }

    const sea = (x: number, y: number): Color => water(x, y, s.time);
    drawGround(
      pb,
      s.bounds,
      [],
      {
        border: sea,
        yard: (x, y, h) => {
          if (paved(x, y)) return bed(x, y);
          const dist = shoreDist(s, x, y);
          if (kind === 1) {
            if (dist >= 2.2 + h * 1.1) return sea(x, y);
            return h < 0.2 ? C.ink : h > 0.82 ? shade(rock, 1.05) : shade(rock, 0.78);
          }
          if (kind === 2) {
            if (dist >= 3.2 + h * 1.2) return sea(x, y);
            if (dist >= 2.1 + h * 0.9) return shade(C.cyan, 0.88);
            if (dist >= 1.1 + h * 0.6) return h < 0.2 ? C.dirt : C.sand;
            return h < 0.12 ? C.lime : C.green;
          }
          if (dist >= 2.5 + h * 1.1) return sea(x, y);
          if (dist >= 1.5 + h * 0.8) return h < 0.2 ? C.dirt : C.sand;
          return h < 0.1 ? C.lime : h > 0.9 ? C.teal : C.green;
        },
        walk: (_x, _y, h) => (h < 0.3 ? C.mist : C.concrete),
        side: waterSide,
      },
      s.path,
    );
  },

  props(pb, s) {
    const t = s.traits;
    const b = s.bounds;
    const kind = islandOf(t);
    const rock = PALETTES[t.pick(K.palette, PALETTES.length)][0];

    if (t.chance(K.extras, 0.5)) drawBricks(pb, s.pile.x, s.pile.y);
    else drawCrates(pb, s.pile.x, s.pile.y);

    if (s.path !== null) drawLamp(pb, s.path.x1 + 1, s.path.y0 + 3, s.active);

    const spots: [number, number][] = [
      [b.x0 + 1, b.y1 - 5],
      [b.x1 - 4, b.y1 - 5],
      [b.x1 - 4, b.y0 + 2],
      [b.x1 - 4, s.hut.y - 5],
      [b.x1 - 4, s.hut.y + 8],
      [8, b.y1 - 5],
    ];
    if (b.x1 - 9 > 17) spots.push([14, b.y1 - 5]);

    const lush = kind === 0 || kind === 2;
    spots.forEach(([x, y], i) => {
      if (kind !== 3 && shoreDist(s, x + 1, y + 1) > 1.3) return;
      if (i > 1 && t.unit(K.trees, i) > (lush ? 0.72 : 0.6)) return;
      if (lush) {
        if (t.unit(K.trees, i + 20) < 0.28) drawBush(pb, x + 1, y + 1);
        else drawPalm(pb, x, y, t.seed + i);
      } else {
        drawBoulder(pb, x, y, rock);
      }
    });
  },
};
