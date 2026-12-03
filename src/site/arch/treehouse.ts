import { hash3 } from '../../engine/hash';
import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { type Archetype, type Footing, type MassView, FH } from '../archetype';
import { CATALOG, inOrder, K } from '../catalog';
import { crackKey } from '../crack';
import { drawGround } from '../draw-ground';
import { drawLogs, drawSurroundings } from '../draw-props';
import { C, L } from '../palette';
import { disc, turned } from '../shapes';

const colors = (...values: string[]): Color[] => values.map((value) => hex('#' + value));
const PALETTES = inOrder(CATALOG.treehouse.palette)({
  oak: colors('925939', 'c79553', 'e8bc83', '97613e', 'bf8045'),
  cedar: colors('a55f46', 'e6a071', 'f6d09f', 'ac7354', 'd38c64'),
  birch: colors('aa9177', 'd5bb91', 'f5ddbd', 'a68b72', 'c8a780'),
  redwood: colors('8f4639', 'bb7350', 'ffcfaa', '9c503e', 'bd6851'),
  walnut: colors('6f4b3e', 'ad855d', 'ddb992', '815944', 'ac775d'),
  chestnut: colors('8d5438', 'd09a65', 'f4ce90', 'a06a42', 'c49252'),
  willow: colors('817150', 'af9b61', 'e3d4a0', '8f7851', 'aea06d'),
  ironwood: colors('746871', '9e8990', 'e5c8bb', '867482', 'ab939a'),
});
const LEAVES = inOrder(CATALOG.treehouse.leaves)({
  summer: colors('275844', '3f8450', '64a952', '90c869'),
  autumn: colors('943d36', 'b85535', 'd57936', 'eda451'),
  blossom: colors('9b536c', 'c97992', 'e994aa', 'ffc4cb'),
  spruce: colors('23534d', '347969', '48a18b', '7dbbab'),
  golden: colors('9a6531', 'c49434', 'e5b942', 'f7d36a'),
  moonlit: colors('34446c', '505e91', '687cb5', '95a9d4'),
});
const LIGHTS = inOrder(CATALOG.treehouse.lights)({ amber: C.sand, mint: C.lime, rose: hex('#ff8eb0'), ice: C.cyan });
const WOOD = hex('#bd8a54');
const ROPE = hex('#dfba79');
const TAU = 2 * Math.PI;

const size = (m: Footing) => Math.min(m.w, m.d);
const radius = (m: Footing) => m.slot === 0
  ? size(m) * 0.33
  : Math.min(Math.sqrt(m.w * m.d) * (m.slot === 1 || m.slot === 4 ? 0.34 : 0.48), size(m) * 0.59);
const crownSpan = (width: number) => width * 0.55 + 1.3 + Math.max(0, width - 19) * 0.34;
const taper = (floor: number) => 1 - floor * 0.024;

function trunkInset(m: Footing, floor: number): number {
  const diameter = 2 * radius(m) * taper(floor);
  return Math.max(0, Math.floor((m.w - diameter - 1.5) / 2));
}

function fullFootprint(m: MassView): MassView {
  // Slot zero starts at the world origin, so its inset view carries the exact inset in x.
  if (m.slot !== 0 || m.x === 0) return m;
  return { ...m, w: m.w + 2 * m.x, d: m.d + 2 * m.x, x: 0, y: 0 };
}

const leaf = (m: MassView) => LEAVES[m.traits.pick(K.accent, LEAVES.length)];
const light = (m: MassView) => LIGHTS[m.traits.pick(K.trim, LIGHTS.length)];
const bark = (m: MassView, a: number, z: number) => {
  const groove = Math.floor(a * (m.slot === 0 ? 63 : 31) + Math.sin(z * 0.22) * 0.65);
  const grain = hash3(m.seed, groove, 4);
  return shade(m.wall, grain < 0.22 ? 0.64 : grain > 0.73 ? 1.14 : 0.94);
};

function line(pb: PixelBuffer, x: number, y: number, z: number, dx: number, dy: number, dz: number, color: Color): void {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx) * 4, Math.abs(dy) * 4, Math.abs(dz) * 2)));
  for (let i = 0; i <= steps; i++) pb.point(x + dx * i / steps, y + dy * i / steps, z + dz * i / steps, color);
}

function roundWall(
  pb: PixelBuffer, x: number, y: number, z: number, height: number,
  profile: (k: number) => number, paint: (angle: number, z: number) => Color,
  cracks: MassView['cracks'] = null, steps = height,
): void {
  const firstColumn = 2 * (x - y);
  for (let i = 0; i <= steps; i++) {
    const dz = height * i / steps;
    const r = profile(i / steps);
    const limit = r * Math.SQRT2;
    for (let col = Math.ceil(firstColumn - 2 * limit - 0.25); col <= firstColumn + 2 * limit - 0.25; col++) {
      // Intersect this projected column with the near half of the circle.
      const across = (col + 0.25 - firstColumn) / 2;
      const toward = Math.sqrt(Math.max(0, limit * limit - across * across));
      const dx = (toward + across) / 2;
      const dy = (toward - across) / 2;
      const angle = Math.atan2(dy, dx) / TAU;
      const side = (L.left + L.right) / 2 + (L.left - L.right) / 2
        * Math.max(-1, Math.min(1, (dy - dx) / r * 1.1));
      const cracked = cracks?.has(crackKey(dy >= dx ? 0 : 1, Math.floor(dy >= dx ? 2 * dx : -2 * dy), Math.floor(z + dz)));
      pb.point(x + dx, y + dy, z + dz, cracked ? C.ink
        : shade(paint(angle < 0 ? angle + 1 : angle, z + dz), Math.round(side * 14) / 14));
    }
  }
}

function roundTop(pb: PixelBuffer, x: number, y: number, z: number, r: number, color: Color): void {
  const centerCol = 2 * (x - y);
  const centerRow = x + y - z;
  const limit = 2 * r * r;
  for (let col = Math.floor(centerCol - 2 * Math.sqrt(limit)); col <= centerCol + 2 * Math.sqrt(limit); col++) {
    const across = (col + 0.25 - centerCol) / 2;
    const depth = limit - across * across;
    if (depth < 0) continue;
    const reach = Math.sqrt(depth);
    for (let row = Math.floor(centerRow - reach); row <= centerRow + reach; row++) {
      const toward = Math.min(row + 0.75 - centerRow, reach);
      pb.point(x + (toward + across) / 2, y + (toward - across) / 2, z, color);
    }
  }
}

function clump(pb: PixelBuffer, m: MassView, x: number, y: number, z: number, r: number, h: number, tone: number): void {
  const foliage = leaf(m);
  // Solve for the near surface along each isometric view ray so the crown has solid edges.
  const vertical = (h / 2) ** 2;
  const horizontal = 2 * r * r;
  const extent = Math.sqrt(horizontal + vertical);
  const halfWidth = 2 * Math.sqrt(horizontal);
  const centerRow = Math.floor(x + y - z - h / 2) + 0.25;
  const slope = Math.sqrt(vertical / horizontal);
  const reach = horizontal / extent;
  for (let row = -Math.floor(extent); row <= extent; row++) {
    const v = row / extent;
    const edgeCol = Math.floor(halfWidth * Math.sqrt(1.03 - v * v));
    for (let col = -edgeCol; col <= edgeCol; col++) {
      const u = col / halfWidth;
      const angle = Math.atan2(v, u);
      const edge = 0.95 + 0.05 * Math.cos(5 * angle + tone) + 0.03 * Math.sin(9 * angle);
      const depth = edge - u * u - v * v;
      if (depth < 0) continue;
      const surface = Math.sqrt(depth);
      const q = reach * (v + surface * slope);
      const px = x + q / 2 + (col + 0.25) / 4;
      const py = y + q / 2 - (col + 0.25) / 4;
      const illumination = -0.65 * v - 0.35 * u + 0.18 * surface
        + 0.075 * Math.cos(angle * 7 + 0.5);
      const color = illumination > 0.54 ? 3 : illumination > 0.04 ? tone + 1 : illumination > -0.32 ? tone : 0;
      pb.point(px, py, px + py - centerRow - row, foliage[color]);
    }
  }
}

function cabin(pb: PixelBuffer, m: MassView, x: number, y: number, z: number, side: number): void {
  const roof = leaf(m)[0];
  pb.box(x, y, z, side, side, 4, m.wall,
    (u, v) => u === side && v > 0 && v < 3 ? (m.active ? light(m) : C.dusk) : shade(WOOD, v === 0 ? 0.67 : L.left),
    (u, v) => u === 2 && v > 0 && v < 3 ? (m.active ? light(m) : C.dusk) : shade(WOOD, L.right));
  const ridge = m.traits.chance(K.roof, 0.5);
  for (let k = 0; k <= 2; k++) {
    pb.box(x - 1 + (ridge ? k : 0), y - 1 + (ridge ? 0 : k), z + 4 + k,
      side + 2 - (ridge ? k * 2 : 0), side + 2 - (ridge ? 0 : k * 2), 1,
      shade(roof, 1.25 + 0.12 * k), roof, shade(roof, L.right));
  }
}

function lantern(pb: PixelBuffer, m: MassView, x: number, y: number, z: number): void {
  const glow = m.active ? shade(light(m), 0.88 + 0.12 * Math.sin(m.time * 4 + x)) : hex('#655044');
  pb.point(x, y, z + 1, C.soilDark);
  pb.point(x, y, z, glow);
  pb.point(x + 0.25, y, z - 1, glow);
}

function deck(pb: PixelBuffer, m: MassView, x: number, y: number, z: number, r: number): void {
  roundWall(pb, x, y, z - 2, 2, () => r, (a) => shade(WOOD, Math.floor(a * 48) % 3 === 0 ? 0.67 : 0.88));
  roundTop(pb, x, y, z, r, WOOD);
  for (let i = 0; i <= 24; i++) {
    const a = (0.015 + i / 105) * TAU;
    const px = x + r * Math.cos(a);
    const py = y + r * Math.sin(a);
    pb.point(px, py, z + 2, ROPE);
    if (i % 6 === 0) {
      line(pb, px, py, z, 0, 0, 3, C.soilDark);
      if (i % 12 === 0) lantern(pb, m, px, py, z + 3);
    }
  }
}

function roots(pb: PixelBuffer, m: MassView, x: number, y: number, r: number): void {
  for (let i = 0; i < 5; i++) {
    const a = (i * 0.135 - 0.15) * TAU;
    const reach = r * (1.56 + m.traits.unit(K.stack, i) * 0.34);
    const steps = Math.ceil((reach - r * 0.68) * 3);
    const wood = shade(m.wall, 0.83);
    for (let k = 0; k <= steps; k++) {
      const t = 0.08 + 0.92 * k / steps;
      const p = r * 0.57 + (reach - r * 0.57) * t;
      const bend = a + t * t * (i % 2 ? 0.2 : -0.2);
      turned(pb, x + p * Math.cos(bend), y + p * Math.sin(bend),
        (u) => ({ r: r * 0.31 * (1 - t) * (1 - u), z: (1 - t) ** 2 * 6 * u }),
        Math.max(1, Math.ceil((1 - t) * 4)), () => wood);
    }
  }
}

function bridge(pb: PixelBuffer, x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
  const length = Math.hypot(dx, dy);
  const count = Math.max(1, Math.ceil(length * 5));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const px = x + dx * t;
    const py = y + dy * t;
    const pz = z + dz * t - 5 * t * (1 - t);
    const ox = -dy / Math.max(1, length);
    const oy = dx / Math.max(1, length);
    line(pb, px - ox, py - oy, pz, 2 * ox, 2 * oy, 0, i % 5 < 2 ? C.soilDark : WOOD);
    for (const side of [-1, 1]) {
      pb.point(px + ox * side, py + oy * side, pz + 2, ROPE);
      if (i % 10 === 0) pb.point(px + ox * side, py + oy * side, pz + 1, ROPE);
    }
  }
}

export const treehouse: Archetype = {
  id: 'treehouse',
  scaffoldAtBase: true,
  label: 'Treehouse village',
  palettes: PALETTES,
  cap: [6, 2],
  clearance: () => 37,
  inset(m, floor) {
    return m.slot === 0 ? trunkInset(m, floor) : 0;
  },
  facade(m) {
    return (_u, v) => shade(m.wall, v % 4 === 0 ? 0.75 : 1);
  },
  shape(pb, view, floor, z) {
    const m = fullFootprint(view);
    const x = m.x + m.w / 2;
    const y = m.y + m.d / 2;
    const r = radius(m);
    const main = m.slot === 0;
    if (floor === 0 && main) roots(pb, m, x, y, r);
    const mushroom = m.slot === 2;
    const idleFloor = Math.min(1, Math.floor(m.built) - 1);
    const windowAngle = m.traits.chance(K.window, 0.5) ? 0.092 : 0.154;
    const trunkRadius = (k: number) => r * (main
      ? 1 + (floor === 0 ? 0.18 * (1 - k) ** 3 : taper(floor) - 1)
      : mushroom ? 0.82 + 0.17 * Math.sin(k * Math.PI / 2) : 1);
    const glow = m.active || (main && floor === idleFloor) ? shade(light(m), 1.22) : C.dusk;
    const plaster = shade(m.wall, 1.1);
    roundWall(pb, x, y, z, FH, trunkRadius, (a, height) => {
      const v = height - z;
      const door = floor === 0 && ((a - 0.125) * r * 12) ** 2 + ((v - 1) / 1.25) ** 2 < 2.85 ** 2;
      const window = ((a - windowAngle) * r * 14) ** 2 + ((v - 5) / 0.87) ** 2;
      if (door) return v < 1 ? WOOD : Math.abs(a - 0.125) < 0.011 && v < 3 ? C.sand : C.soilDark;
      if (window < 2.15 ** 2) {
        if (window > 1.46 ** 2) return ROPE;
        return glow;
      }
      return mushroom ? plaster : bark(m, a, height);
    }, m.cracks, mushroom || (main && floor === 0) ? FH * 2 : FH);
    if (main && m.cracks?.size && floor === Math.max(0, idleFloor)) {
      // The inset bark needs a visible split between the two staggered decks.
      const split = [-1.35, -1.6, -1.15, -1.3, -0.7, -0.55, -0.72];
      for (let i = 0; i < split.length; i++) {
        const angle = 0.125 * TAU + split[i] / r;
        const rr = trunkRadius((i + 1) / FH) + 0.13;
        pb.point(x + rr * Math.cos(angle), y + rr * Math.sin(angle), z + i + 1, C.ink);
      }
    }
    if (main) {
      const side = floor % 2 ? 1 : -1;
      const px = x + r * (0.43 + side * 0.45);
      const py = y + r * (0.43 - side * 0.45);
      deck(pb, m, px, py, z + 2, r * 0.67);
      if (floor % 2 === 0 || m.traits.chance(K.extras, 0.55)) {
        cabin(pb, m, Math.round(px + (side > 0 ? r * 0.33 : -1)), Math.round(py + (side < 0 ? r * 0.33 : -1)), z + 2, size(m) > 15 ? 3 : 2);
      }
    }
    return true;
  },
  roof(pb, view, z) {
    const m = fullFootprint(view);
    const x = m.x + m.w / 2;
    const y = m.y + m.d / 2;
    const r = radius(m);
    roundTop(pb, x, y, z, r * (m.slot === 0 ? taper(z / FH - 1) : 1), WOOD);
    if (m.slot === 0) {
      const span = crownSpan(size(m));
      const uneven = m.traits.chance(K.cornice, 0.5) ? 1 : -1;
      const lobes = [
        [-0.47, -0.46, 4, 0.67, 14, 1],
        [0.49, -0.34, 2, 0.62, 14, 1],
        [-0.45, 0.43, 1, 0.62, 13, 2],
        [0.41, 0.44, 0, 0.66, 12, 1],
        [-0.19, -0.02, 8, 0.71, 15, 2],
        [0.1 * uneven, 0.56, 1, 0.46, 11, 1],
        [-0.58, 0.13, 9, 0.41, 10, 2],
        [0.32, -0.18, 9, 0.42, 11, 1],
      ];
      for (const side of [-1, 1]) {
        const dx = r * (0.26 + side * 0.3);
        const dy = r * (0.26 - side * 0.3);
        for (let i = 0; i <= 3; i++) {
          line(pb, x + dx * 0.5, y + dy * 0.5, z - 3 + i, dx * 1.8, dy * 1.8, 8, shade(m.wall, i < 2 ? 0.67 : 0.9));
        }
      }
      for (const [dx, dy, rise, width, height, tone] of lobes) {
        const lift = Math.max(0, dx + dy) * Math.max(0, span - 12);
        clump(pb, m, x + dx * span, y + dy * span, z + rise - 2 + lift, width * span, height, tone);
      }
    } else if (m.slot === 2) {
      const cap = shade(m.wall, 0.84);
      const mushroom = m.traits.chance(K.wingRoof, 0.5) ? hex('#b8524d') : hex('#a76545');
      turned(pb, x, y, (k) => ({
        r: r * 1.34 * Math.cos(k * Math.PI / 2),
        z: z - 1 + 8 * k,
      }), 32, (a, h) => {
        const v = h - z;
        const spot = Math.cos(a * TAU * 7 + 0.5 * Math.floor(v / 3)) + Math.cos(v * 2.25);
        return v < 0 ? cap : spot > 1.05 ? C.sand : mushroom;
      });
    } else if (m.slot === 3) {
      disc(pb, x, y, z + 0.06, r * 0.91, WOOD);
      disc(pb, x, y, z + 0.1, r * 0.61, C.soilDark);
      turned(pb, x, y, (k) => ({ r, z: z + 2 * k }), 12, (a) => bark(m, a, z));
      pb.box(Math.round(x) - 1, Math.round(y) - 1, z, 2, 2, 2, WOOD, C.soil, C.soilDark);
    } else {
      deck(pb, m, x, y, z, r * 1.24);
      cabin(pb, m, Math.round(x) - 1, Math.round(y) - 1, z, 2);
      clump(pb, m, x - r * 0.55, y - r * 0.62, z + 1, r * 0.85, 10, 1);
    }
  },
  ground(pb, s) {
    const main = s.masses.find((m) => m.slot === 0);
    const x = main ? main.x + main.w / 2 : s.bounds.x0;
    const y = main ? main.y + main.d / 2 : s.bounds.y0;
    const curve = s.traits.chance(K.hut, 0.5) ? 1 : -1;
    const moss = colors('4c6b42', '537647', '64824d', '3f6140');
    const forest = (px: number, py: number, h: number) =>
      moss[h < 0.13 ? 2 : h > 0.89 ? 3 : Math.sin(px * 0.43 + py * 0.29) > 0.2 ? 1 : 0];
    drawGround(pb, s.bounds, [], {
      border: forest,
      yard: (px, py, h) => main && py > y && Math.abs(px - x - curve * 3 * Math.sin((py - y) * 0.23)) < 1.75
        ? (h < 0.23 ? C.dirtDark : C.dirt) : forest(px, py, h),
    });
  },
  props(pb, s) {
    drawLogs(pb, s.pile.x, s.pile.y);
    const main = s.masses.find((m) => m.slot === 0 && m.built >= 1);
    drawSurroundings(pb, s, 0.68, (p, x, y) => {
      if (!main) return;
      p.box(x + 1, y + 1, 0, 1, 1, 5, WOOD, C.soil, C.soilDark);
      clump(p, main, x + 1.5, y + 1.5, 3, 1.7, 7, 1);
    });
    const b = s.bounds;
    for (let i = 0; i < 14; i++) {
      const x = b.x0 + 2 + s.traits.unit(K.trees, 35 + i) * (b.x1 - b.x0 - 5);
      const y = b.y1 - 1.5 - s.traits.unit(K.extras, 40 + i) * 2.5;
      line(pb, x, y, 0, 0, 0, 3, C.green);
      line(pb, x, y, 1, 0.8, 0, 2, C.leaf);
      line(pb, x, y, 1, 0, 0.75, 1, C.lime);
      if (i % 3 === 0) pb.point(x, y, 3, i % 2 ? C.sand : hex('#eaa0b4'));
    }
    if (!main) return;
    const x = main.x + main.w / 2;
    const y = main.y + main.d / 2;
    const r = radius(main);
    const top = Math.floor(main.built) * FH;
    const fx = b.x1 - 13;
    const fy = b.y1 - 6;
    disc(pb, fx, fy, 0.6, 1.35, C.soilDark);
    for (let i = 0; i < 8; i++) pb.point(fx + Math.cos(i * TAU / 8), fy + Math.sin(i * TAU / 8), 1, C.mist);
    line(pb, fx - 0.64, fy + 0.44, 1, 1.28, -0.88, 0, WOOD);
    pb.point(fx + 0.28, fy, 2, C.orange);
    pb.point(fx - 0.35, fy + 0.2, 2, C.orange);
    const flame = s.active ? Math.sin(s.time * 8) : 0;
    line(pb, fx, fy, 2, -0.2, -0.15, 2 + flame * 0.75, C.sand);

    for (const wing of s.masses) {
      if ((wing.slot !== 1 && wing.slot !== 4) || wing.built < 1) continue;
      const wx = wing.x + wing.w / 2;
      const wy = wing.y + wing.d / 2;
      const distance = Math.hypot(wx - x, wy - y);
      if (distance < 1) continue;
      const ux = (wx - x) / distance;
      const uy = (wy - y) / distance;
      const end = Math.floor(wing.built) * FH;
      const start = Math.min(top - FH + 2, Math.max(2, Math.round((end - 2) / FH) * FH + 2));
      const reach = distance - r - radius(wing) * 0.95;
      if (reach > 0) bridge(pb, x + ux * r, y + uy * r, start, ux * reach, uy * reach, end - start);
    }
    const liftX = x + r * 0.83;
    const liftY = y + r * 0.76;
    const lift = 1 + (s.active ? (0.5 - 0.5 * Math.cos(s.time * 2.4)) * (top - 3) : 0);
    line(pb, x + r * 0.48, y + r * 0.44, top - 1, r * 0.35, r * 0.32, 0, WOOD);
    line(pb, liftX, liftY, lift + 2, 0, 0, top - lift - 3, ROPE);
    turned(pb, liftX, liftY, (k) => ({ r: 0.7 + k * 0.3, z: lift + 2 * k }), 8, (a) => Math.floor(a * 22) % 2 ? WOOD : C.dirtDark);
    disc(pb, liftX, liftY, lift + 2, 0.85, C.soilDark);
    const swingX = x + r * 1.46;
    const swingY = y + r * 0.15;
    const sway = s.active ? Math.sin(s.time * 3.8) * 1.35 : 0;
    line(pb, x + r * 0.75, swingY, 7, r * 0.84, 0, 0, C.soil);
    for (const offset of [0, 0.9]) line(pb, swingX + offset, swingY, 7, 0, sway, -5 + Math.abs(sway) * 0.48, ROPE);
    line(pb, swingX - 0.22, swingY + sway, 2 + Math.abs(sway) * 0.48, 1.35, 0, 0, WOOD);
    if (!s.active || main.built !== main.target) return;
    const span = crownSpan(size(main));
    for (let i = 0; i < 3; i++) {
      const a = s.time * 0.85 + i * TAU / 3;
      const bx = x + Math.cos(a) * (span + 1.3);
      const by = y + Math.sin(a) * (span + 1.3);
      const bz = top + 18 + i * 2;
      const flap = Math.sin(s.time * 12 + i) > 0 ? 1 : -1;
      line(pb, bx, by, bz, 0.65, -0.35, flap, C.dusk);
      line(pb, bx, by, bz, -0.65, 0.35, flap, C.dusk);
      pb.point(bx + 0.2, by + 0.25, bz + 1, C.white);
    }
  },
};
