import { type Color, type Paint, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type Footing, type MassView, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawHut, drawPine, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { flag, turned } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.airship.palette)({
  'art deco limestone': coats('#dfd9ca', '#cfc7b4', '#b8684c', '#7c8d99', '#e8e2d5'),
  'imperial cream': coats('#f0e5cc', '#dfcfa9', '#b84a48', '#5c768d', '#e6d7b8'),
  'transatlantic navy': coats('#3b5284', '#cfd6df', '#c8504b', '#5d7a9e', '#d9dfe6'),
  'terracotta post': coats('#c4684c', '#e2d2b5', '#8c4438', '#687d8a', '#d8c39e'),
  'zeppelin silver': coats('#c5cdd6', '#aeb8c4', '#3f68a8', '#7d8a99', '#dce1e7'),
  'verdigris copper': coats('#599488', '#dfd7c5', '#b86246', '#466f73', '#cfc5b0'),
  'ochre terminal': coats('#d9a34a', '#e6dcc5', '#9e473c', '#5b6f82', '#d4c7ad'),
  'midnight beacon': coats('#334066', '#b8c2d1', '#d97a46', '#4a5a88', '#9ea9bc'),
});

/** Hull and trim stripe colors for each named airship livery. */
const LIVERIES = inOrder(CATALOG.airship.airship)({
  silver: [hex('#cdd6df'), hex('#b13e53')] as [Color, Color],
  crimson: [hex('#bf404a'), hex('#f3e7c6')] as [Color, Color],
  navy: [hex('#324d8a'), hex('#f0c243')] as [Color, Color],
  gold: [hex('#e3b344'), hex('#29366f')] as [Color, Color],
  emerald: [hex('#2f8d6a'), hex('#f2efe4')] as [Color, Color],
  ivory: [hex('#f0eadb'), hex('#3b5dc9')] as [Color, Color],
  copper: [hex('#c96b44'), hex('#257179')] as [Color, Color],
});

const WING_KINDS = ['hangar', 'post', 'fuel'] as const;
type WingKind = (typeof WING_KINDS)[number];

const wingOf = (m: MassView): WingKind =>
  WING_KINDS[(m.slot - 1 + m.traits.pick(K.wingRoof, WING_KINDS.length)) % WING_KINDS.length];

const floorsOf = (m: Footing): number => Math.max(1, Math.round(m.target));
const isDone = (m: MassView): boolean => Math.abs(m.built - m.target) < 1e-3 && m.built >= 1;

/** Shaft width of the mooring tower at a given floor, stepping in for an Art Deco taper. */
function towerWidth(m: Footing, floor: number): number {
  const floors = floorsOf(m);
  const topW = m.w >= 15 ? 6 : 5;
  if (floors >= 6 && m.w >= 15 && floor < Math.floor(floors * 0.25)) return topW + 4;
  if (floors >= 3 && floor < Math.floor(floors * 0.45)) return topW + 2;
  return topW;
}

/** Barrel-vaulted hangar roof spanning the wing's shorter horizontal axis. */
function drawHangarVault(pb: PixelBuffer, m: MassView, z: number): void {
  const acrossX = m.w <= m.d;
  const span = acrossX ? m.w : m.d;
  const half = span / 2;
  const rise = Math.max(4, Math.round(span * 0.65));
  const stripe = LIVERIES[m.traits.pick(K.accent, LIVERIES.length)][1];
  for (let i = 0; i < span; i++) {
    const off = (i + 0.5 - half) / half;
    const h = Math.max(1, Math.round(rise * Math.sqrt(Math.max(0, 1 - off * off))));
    const rib = i === 0 || i === span - 1;
    const base = rib ? stripe : m.wall;
    const topPaint: Paint = (cx, cy) => {
      const along = acrossX ? cy - m.y : cx - m.x;
      const tone = rib ? stripe : along % 3 === 0 ? shade(m.wall, 0.9) : m.wall;
      return shade(tone, 1.04 - Math.abs(off) * 0.14);
    };
    if (acrossX) {
      pb.box(m.x + i, m.y, z, 1, m.d, h, topPaint, shade(base, L.left), shade(base, L.right));
    } else {
      pb.box(m.x, m.y + i, z, m.w, 1, h, topPaint, shade(base, L.left), shade(base, L.right));
    }
  }
}

/** Horizontal pressurized gas/fuel storage tanks on the fuel store roof. */
function drawFuelTanks(pb: PixelBuffer, m: MassView, z: number): void {
  const [, stripe] = LIVERIES[m.traits.pick(K.accent, LIVERIES.length)];
  const alongX = m.w >= m.d;
  const count = (alongX ? m.d : m.w) >= 8 ? 2 : 1;
  const len = Math.max(4, (alongX ? m.w : m.d) - 2);
  for (let idx = 0; idx < count; idx++) {
    const offset = count === 1 ? (alongX ? m.d : m.w) / 2 : 2.3 + idx * 3.4;
    const r = 1.4;
    const steps = Math.ceil(len * 4);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const end = t < 0.12 ? Math.sqrt(t / 0.12) : t > 0.88 ? Math.sqrt((1 - t) / 0.12) : 1;
      const rad = r * end;
      const band = (t > 0.25 && t < 0.34) || (t > 0.66 && t < 0.75);
      const base = band ? stripe : C.white;
      for (let j = 0; j < 20; j++) {
        const a = (j / 20) * Math.PI;
        const off = rad * Math.cos(a);
        const cz = z + 1 + Math.round(rad * 2.2 * Math.sin(a));
        const c = shade(base, a < 1.1 ? L.top : a < 2.2 ? L.left : L.right);
        if (alongX) pb.point(m.x + 1 + t * len, m.y + offset + off, cz, c);
        else pb.point(m.x + offset + off, m.y + 1 + t * len, cz, c);
      }
    }
  }
}

/** A 1930s striped airship moored to the tower mast, swaying gently when active. */
function drawAirship(pb: PixelBuffer, s: Scene, main: MassView): void {
  const t = s.traits;
  const [hull, stripe] = LIVERIES[t.pick(K.accent, LIVERIES.length)];
  const pattern = t.pick(K.trim, 3);
  const cx = s.tw / 2;
  const cy = s.tw / 2;
  const zMast = floorsOf(main) * FH + 13;

  // Keep the entire airship inside the plot's left and right screen edges.
  const xNose = cx + 2.0;
  const maxDiff = s.bounds.x1 - s.bounds.y0 - 2.0;
  const availLen = Math.max(8, Math.floor(cy + maxDiff - xNose - 1));
  const len = Math.min(Math.round(s.tw * 1.45 + 7), availLen);
  const rad = Math.min(5.2, Math.max(3.0, len * 0.145));

  const swayY = s.active ? Math.sin(s.time * 1.4) * 0.65 : Math.sin(s.time * 0.45) * 0.2;
  const bobZ = s.active ? Math.round(Math.sin(s.time * 2.1) * 1.1) : 0;
  const swayAt = (u: number): number => swayY * u * u;
  const zAt = (u: number): number => zMast + bobZ * u;
  const radiusAt = (u: number): number => {
    if (u < 0.28) return rad * Math.pow(u / 0.28, 0.52);
    if (u <= 0.62) return rad * (1 + 0.04 * Math.sin(((u - 0.28) / 0.34) * Math.PI));
    return rad * Math.pow(Math.max(0, 1 - u) / 0.38, 0.72);
  };

  // Mooring collar linking mast tip to the airship nose.
  pb.point(cx + 1.4, cy, zMast, C.crane);
  pb.point(cx + 1.8, cy, zMast, C.white);

  // Hull envelope.
  const xSteps = Math.ceil(len * 5);
  for (let i = 0; i <= xSteps; i++) {
    const u = i / xSteps;
    const px = xNose + u * len;
    const py0 = cy + swayAt(u);
    const pz0 = zAt(u);
    const r = radiusAt(u);
    const around = Math.max(20, Math.ceil(r * 28));
    for (let j = 0; j < around; j++) {
      const a = (j / around) * 2 * Math.PI;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      if (cos - sin < -0.35) continue;
      let base = hull;
      if (u < 0.03) base = C.crane;
      else if (u < 0.085) base = stripe;
      else if (Math.abs(sin) < 0.15 && u > 0.14 && u < 0.86) base = stripe;
      else if ((u > 0.18 && u < 0.23) || (u > 0.77 && u < 0.82)) {
        base = pattern === 1 && (Math.floor(a * 6) + Math.floor(u * 40)) % 2 === 0 ? hull : stripe;
      } else if (pattern === 2 && Math.abs(sin - 0.52) < 0.08 && u > 0.24 && u < 0.74) {
        base = stripe;
      }
      const light = sin > 0.45 ? 1.08 : sin > -0.15 ? 0.94 : sin > -0.65 ? 0.76 : 0.62;
      pb.point(px, py0 + r * cos, pz0 + r * 2.4 * sin, shade(base, light));
    }
  }

  // Cruciform tail fins near the stern.
  const finSpan = Math.max(2.4, rad * 0.82);
  for (let u = 0.77; u <= 0.96; u += 0.012) {
    const k = (u - 0.77) / 0.19;
    const reach = finSpan * Math.min(1, k * 1.45);
    const r0 = radiusAt(u) * 0.85;
    const px = xNose + u * len;
    const py0 = cy + swayAt(u);
    const pz0 = zAt(u);
    const tip = k > 0.72;
    for (let d = 0; d <= reach; d += 0.25) {
      const c = tip || d > reach - 0.45 ? stripe : hull;
      // Top vertical fin and smaller ventral fin.
      pb.point(px, py0, pz0 + (r0 + d) * 2.4, shade(c, L.left));
      if (d <= reach * 0.65) pb.point(px, py0, pz0 - (r0 + d) * 2.4, shade(c, L.right));
      // Near and far horizontal stabilizer fins.
      pb.point(px, py0 + r0 + d, pz0, shade(c, L.top));
      pb.point(px, py0 - r0 - d, pz0, shade(c, L.right));
    }
  }

  // Passenger gondola with lit windows below the forward hull.
  const g0 = 0.25;
  const g1 = 0.48;
  const gZ = Math.round(zAt(0.36) - rad * 2.4 - 4);
  for (let u = g0; u <= g1; u += 0.012) {
    const px = xNose + u * len;
    const py0 = cy + swayAt(u);
    const taper = u < g0 + 0.04 ? (u - g0) / 0.04 : u > g1 - 0.04 ? (g1 - u) / 0.04 : 1;
    const halfW = 0.85 * Math.max(0.35, taper);
    for (let dy = -halfW; dy <= halfW; dy += 0.25) {
      for (let dz = 0; dz < 4; dz++) {
        const win = dz === 2 && u > g0 + 0.03 && u < g1 - 0.03 && Math.floor(u * 48) % 2 === 0;
        const c = win ? (s.active ? C.sand : C.navy) : dz === 0 ? stripe : C.white;
        const light = dy > 0.2 ? L.left : dz === 3 ? L.top : L.right;
        pb.point(px, py0 + dy, gZ + dz, shade(c, light));
      }
    }
  }

  // Side engine pods with spinning propellers.
  const spin = s.active ? s.time * 18 : Math.PI / 4;
  for (const [idx, pu] of [0.35, 0.54].entries()) {
    const px = xNose + pu * len;
    const py = cy + swayAt(pu) + rad * 0.92;
    const pz = Math.round(zAt(pu) - rad * 0.75);
    pb.point(px, py - 0.4, pz, C.slate);
    pb.point(px, py, pz, hull);
    pb.point(px + 0.5, py, pz, stripe);
    const a = spin + idx * 1.4;
    for (const sgn of [-1, 1]) {
      for (let r = 0.3; r <= 1.35; r += 0.3) {
        const blade = r > 1.0 ? C.sand : C.white;
        pb.point(px + 0.8, py + sgn * r * Math.cos(a), pz + Math.round(r * 2.2 * Math.sin(a)), blade);
      }
    }
  }
}

/** An airship port: an Art Deco mooring tower with a giant striped airship, mail hoist, hangar, post office and fuel store. */
export const airship: Archetype = {
  id: 'airship',
  label: 'Airship port',
  palettes: PALETTES,
  cap: [8, 2],
  clearance: () => 44,

  inset(m, floor) {
    if (m.slot !== 0) return 0;
    return Math.floor((m.w - towerWidth(m, floor)) / 2);
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const pilaster = shade(m.wall, light * 1.12);
    const trim = shade(m.wall, light * 0.84);
    const [, stripe] = LIVERIES[m.traits.pick(K.accent, LIVERIES.length)];
    const accent = shade(stripe, light);
    const width = 2 * (face === 0 ? m.w : m.d);
    const winKind = m.traits.pick(K.window, 3);
    const glassOff = shade(C.navy, light * 0.95);
    const glassOn = shade(C.sand, face === 0 ? 1.04 : 0.92);

    const litAt = (u: number): boolean => {
      if (!m.active) return false;
      return hash3(m.seed + m.lightTick, floor * 13 + face, u >> 2) > 0.22;
    };

    if (m.slot === 0) {
      return (u, v) => {
        if (v === FH - 1) return trim;
        if (floor === 0 && face === 0 && m.door >= 0 && Math.abs(u - m.door) <= 1 && v <= 5) {
          if (v === 5 || Math.abs(u - m.door) === 1) return accent;
          return m.active ? glassOn : C.dusk;
        }
        if (u === 0 || u === width - 1 || u % 4 === 0) return pilaster;
        const bay = u % 4;
        const isWin =
          winKind === 0
            ? (bay === 1 || bay === 2) && v >= 2 && v <= 6
            : winKind === 1
              ? (bay === 1 || bay === 2) && v >= 2 && v <= 5 && !(v === 5 && bay === 2)
              : v >= 3 && v <= 6;
        if (isWin) return litAt(u) ? glassOn : glassOff;
        if (v === 1 && floor % 2 === 1) return accent;
        return wall;
      };
    }

    const kind = wingOf(m);
    if (kind === 'hangar') {
      const gable = (face === 0 && m.w <= m.d) || (face === 1 && m.d < m.w);
      const gate = shade(C.slate, light);
      return (u, v) => {
        if (gable) {
          const off = Math.abs(u + 0.5 - width / 2);
          if (off < Math.min(7, width / 2 - 2) && floor * FH + v < Math.min(floorsOf(m) * FH - 2, 12)) {
            if (v % 3 === 0 || u % 3 === 0) return shade(gate, 0.85);
            return m.active && off < 2 ? glassOn : gate;
          }
        }
        if (v === FH - 1) return accent;
        return u % 4 === 0 ? trim : wall;
      };
    }

    if (kind === 'post') {
      return (u, v) => {
        if (v === FH - 1) return trim;
        if (floor === 0 && face === 0 && m.door >= 0 && Math.abs(u - m.door) <= 1 && v <= 5) {
          return v === 5 ? accent : C.dusk;
        }
        if (u % 4 === 2 && v >= 2 && v <= 5) return litAt(u) ? glassOn : glassOff;
        if (v === 6 && floor === floorsOf(m) - 1) return accent;
        return u % 4 === 0 ? pilaster : wall;
      };
    }

    // Fuel store: reinforced concrete panels with warning bands.
    return (u, v) => {
      if (v === 0 || v === FH - 1) return trim;
      if (v === 5) return (u >> 1) % 2 === 0 ? accent : shade(C.crane, light);
      return u % 6 === 0 ? trim : wall;
    };
  },

  trim(pb, m, floor, z) {
    if (m.slot === 0) {
      // Rope hoist on the front-left face carrying mail bags up the tower.
      const rx = m.x + 1.5;
      const ry = m.y + m.d + 0.4;
      for (let dz = 0; dz < FH; dz++) {
        pb.point(rx, ry, z + dz, C.dirtDark);
      }
      // Each floor draws the bags that are passing it: the wall steps back, and the rope with it.
      const total = floorsOf(m) * FH;
      const bags = Math.max(1, Math.min(3, Math.floor(total / 16)));
      for (let i = 0; i < bags; i++) {
        const travel = m.active ? (m.time * 11 + (i * total) / bags) % Math.max(4, total - 3) : i * 3;
        const bz = 2 + Math.round(travel);
        if (bz < z || bz >= z + FH || bz >= total - 1) continue;
        pb.point(rx, ry + 0.2, bz, C.dirt);
        pb.point(rx + 0.4, ry + 0.2, bz, C.dirt);
        pb.point(rx, ry + 0.2, bz + 1, C.red);
        pb.point(rx + 0.4, ry + 0.2, bz + 1, C.sand);
      }
      return;
    }

    // Air-mail loading canopy and postboxes on the post office wing.
    if (wingOf(m) === 'post' && floor === 0) {
      const [, stripe] = LIVERIES[m.traits.pick(K.accent, LIVERIES.length)];
      pb.box(m.x + 1, m.y + m.d, z + 5, Math.max(2, m.w - 2), 1, 1, stripe, shade(stripe, L.left), shade(stripe, L.right));
      pb.point(m.x + 1.5, m.y + m.d + 0.4, z, C.red);
      pb.point(m.x + 1.5, m.y + m.d + 0.4, z + 1, C.red);
    }
  },

  roof(pb, m, z) {
    const [, stripe] = LIVERIES[m.traits.pick(K.accent, LIVERIES.length)];
    if (m.slot === 0) {
      // Cantilevered observation and landing deck with perimeter railing.
      const x0 = m.x - 1;
      const y0 = m.y - 1;
      const w = m.w + 2;
      const d = m.d + 2;
      pb.box(x0, y0, z, w, d, 2, shade(C.concrete, 1.04), shade(m.wall, L.left), shade(m.wall, L.right));
      for (let x = x0; x <= x0 + w; x++) {
        pb.point(x, y0 + d, z + 3, C.white);
        if ((x - x0) % 2 === 0) pb.point(x, y0 + d, z + 2, C.slate);
      }
      for (let y = y0; y <= y0 + d; y++) {
        pb.point(x0 + w, y, z + 3, shade(C.white, 0.85));
        if ((y - y0) % 2 === 0) pb.point(x0 + w, y, z + 2, C.slate);
      }

      // Tapered Art Deco mooring mast with docking collar and aviation beacon.
      const cx = m.x + m.w / 2;
      const cy = m.y + m.d / 2;
      turned(
        pb,
        cx,
        cy,
        (k) => ({ r: 1.5 * (1 - k * 0.72), z: z + 2 + k * 12 }),
        12,
        (_a, at) => (at > z + 11 ? stripe : C.white),
      );
      // Mooring ring at z + 13.
      for (let j = 0; j < 16; j++) {
        const a = (j / 16) * 2 * Math.PI;
        pb.point(cx + 1.4 * Math.cos(a), cy + 1.4 * Math.sin(a), z + 13, C.crane);
      }
      pb.point(cx, cy, z + 15, C.white);
      pb.point(cx, cy, z + 16, m.blink ? C.red : C.orange);
      return;
    }

    const kind = wingOf(m);
    if (kind === 'hangar') {
      drawHangarVault(pb, m, z);
      return;
    }
    if (kind === 'fuel') {
      pb.box(m.x, m.y, z, m.w, m.d, 1, C.concrete, shade(m.wall, L.left), shade(m.wall, L.right));
      drawFuelTanks(pb, m, z + 1);
      return;
    }

    // Post office pitched roof with postal flag.
    const steps = Math.min(3, Math.floor(Math.min(m.w, m.d) / 2));
    for (let k = 0; k < steps; k++) {
      pb.box(
        m.x + k,
        m.y + k,
        z + k * 2,
        m.w - 2 * k,
        m.d - 2 * k,
        2,
        stripe,
        shade(stripe, L.left),
        shade(stripe, L.right),
      );
    }
    flag(pb, m.x + Math.floor(m.w / 2), m.y + Math.floor(m.d / 2), z + steps * 2, C.crane, m.time, 6);
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    const turfPick = s.traits.pick(K.hut, 3);
    const turf = [hex('#7ea862'), hex('#9fb36b'), hex('#6b9968')][turfPick];
    // Painted airfield landing circle in the open front apron.
    const ringX = s.tw + Math.max(3, Math.floor((b.x1 - s.tw - 2) / 2));
    const ringY = s.tw + Math.max(3, Math.floor((b.y1 - s.tw - 2) / 2));
    const ringR = Math.max(2.6, Math.min(5.2, Math.min(b.x1 - ringX - 2, b.y1 - ringY - 2)));

    drawGround(
      pb,
      b,
      pads,
      {
        border: grass,
        yard: (x, y, h) => {
          const dist = Math.hypot(x + 0.5 - ringX, y + 0.5 - ringY);
          if (Math.abs(dist - ringR) < 0.65) {
            return (x + y) % 2 === 0 ? C.white : C.crane;
          }
          if (dist < 1.1) return C.white;
          // Taxiway strip connecting the apron toward the tower.
          if (Math.abs(x - y) <= 1 && x >= s.tw && x <= ringX) {
            return h < 0.2 ? shade(C.concrete, 0.92) : C.concrete;
          }
          return h < 0.14 ? shade(turf, 0.9) : h > 0.9 ? shade(turf, 1.08) : turf;
        },
        walk: (_x, _y, h) => (h < 0.2 ? shade(C.concrete, 0.9) : C.concrete),
      },
      s.path,
    );
  },

  props(pb, s) {
    const t = s.traits;
    const plant = t.chance(K.snow, 0.45) ? drawPine : drawTree;
    drawSurroundings(pb, s, 0.35, plant);
    drawHut(pb, s.hut.x, s.hut.y, [C.white, C.sand, C.sky][t.pick(K.roofColor, 3)]);
    drawCrates(pb, s.pile.x, s.pile.y);

    // Airfield windsock near the front-left of the landing circle.
    const wx = s.tw + 1;
    const wy = Math.min(s.bounds.y1 - 4, s.tw + 3);
    for (let z = 0; z < 9; z++) pb.point(wx, wy, z, C.white);
    const flutter = Math.floor(s.time * (s.active ? 5 : 1.5)) % 2 === 0;
    pb.point(wx + 1, wy, 8, C.orange);
    pb.point(wx + 2, wy, 8, C.white);
    pb.point(wx + 3, wy, flutter ? 8 : 7, C.orange);

    const main = s.masses.find((m) => m.slot === 0);
    if (main !== undefined && isDone(main)) {
      drawAirship(pb, s, main);
    }
  },
};
