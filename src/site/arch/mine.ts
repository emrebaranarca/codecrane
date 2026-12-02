import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawLogs, drawPine, drawSurroundings } from '../draw-props';
import { C, L } from '../palette';
import { pyramid } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);
const PALETTES = inOrder(CATALOG.mine.palette)({
  granite: coats('#777989', '#827c85', '#888492', '#696c78', '#81818a'),
  shale: coats('#515871', '#5a6179', '#656d84', '#49526a', '#69718a'),
  sandstone: coats('#a18566', '#aa8b70', '#9e7e5c', '#937454', '#af9478'),
  'copper rock': coats('#68877e', '#638276', '#76938b', '#57756f', '#7d9789'),
  chalk: coats('#b7afb0', '#a9a0a3', '#bdb9b5', '#a5a1a8', '#c1b5ad'),
  ironstone: coats('#865e54', '#91695c', '#9a7260', '#755048', '#a57767'),
  greenstone: coats('#69775b', '#727f62', '#7d8a69', '#5b6850', '#879276'),
  gneiss: coats('#857589', '#948295', '#9d889b', '#75677e', '#8a7c9c'),
});
const CRYSTALS = inOrder(CATALOG.mine.crystal)({
  cyan: C.cyan, amethyst: hex('#bc86ff'), emerald: C.lime,
  amber: C.sand, rose: hex('#ff8cb4'), sapphire: hex('#659aff'),
});
const FRAMES = inOrder(CATALOG.mine.headframe)({
  timber: hex('#ba834e'), steel: C.mist, red: hex('#df5c4e'),
});
const crystal = (m: MassView): Color => CRYSTALS[m.traits.pick(K.accent, CRYSTALS.length)];
const metal = hex('#424552');
const rail = hex('#a4a2a3');
const timber = hex('#ab774d');
const tunnel = hex('#221e29');

function portal(m: MassView, floor: number, face: 0 | 1): number {
  const span = face === 0 ? m.w : m.d;
  const offset = m.traits.pick(K.window, 3) - 1;
  return span + (face === 0 ? -1 : 1) * (offset + (floor % 3) - 1);
}

function rockBox(pb: PixelBuffer, x: number, y: number, z: number, w: number, d: number, h: number, rock: Color): void {
  pb.box(x, y, z, w, d, h, shade(rock, 1.15), shade(rock, L.left), shade(rock, L.right));
}

function headframe(pb: PixelBuffer, m: MassView, z: number): void {
  const x = m.x + m.w / 2;
  const y = m.y + m.d / 2;
  const radius = Math.max(7, Math.min(15, (m.w + m.d) / 2));
  const scale = radius / 7;
  const height = Math.round(16 * scale);
  const hub = height + Math.round(3 * scale);
  const color = FRAMES[m.traits.pick(K.roofColor, FRAMES.length)];
  const large = radius >= 10;
  const front = shade(color, 1.17);
  const side = shade(color, 0.73);
  for (let h = 0; h <= height; h++) {
    const spread = (3.15 - 1.85 * h / height) * scale;
    const depth = (1.45 - 0.7 * h / height) * scale;
    for (const dx of [-spread, spread]) {
      for (const dy of [-depth, depth]) {
        pb.point(x + dx, y + dy, z + h, dy > 0 ? front : side);
        pb.point(x + dx + 0.5, y + dy, z + h, color);
        if (large) {
          pb.point(x + dx - 0.5, y + dy, z + h, front);
          pb.point(x + dx, y + dy - 0.5, z + h, side);
          pb.point(x + dx, y + dy + 0.5, z + h, side);
        }
      }
    }
    if (h <= height * 0.75) {
      const brace = spread * (1 - 2 * h / (height * 0.75));
      for (const dx of [-brace, brace]) pb.point(x + dx, y + depth, z + h, side);
    }
  }
  for (const fraction of [0.25, 0.62, 1]) {
    const h = Math.round(height * fraction);
    const spread = (3.3 - 1.85 * fraction) * scale;
    const depth = (1.45 - 0.7 * fraction) * scale;
    for (let dx = -spread; dx <= spread; dx += 0.25) {
      pb.point(x + dx, y + depth + 0.15, z + h, front);
      pb.point(x + dx, y + depth + 0.15, z + h - 1, side);
    }
  }

  const wheelY = y + 1.25 * scale;
  const spin = m.active ? m.time * 2.7 : 0.2;
  const wheel = (a: number, r: number, paint: Color): void => {
    const dx = r * 0.5 * Math.cos(a);
    pb.point(x + dx, wheelY, z + hub + dx + r * Math.sin(a), paint);
  };
  for (let h = 1; h <= hub; h++) {
    pb.point(x + (radius - 0.7) / 2, wheelY - 0.25, z + h, metal);
  }
  for (let a = 0; a < 2 * Math.PI; a += 0.32 / radius) {
    wheel(a, radius, C.ink);
    wheel(a, radius - 0.6, Math.sin(a) > 0 ? front : color);
    wheel(a, radius - 1.45, side);
  }
  for (let i = 0; i < 6; i++) {
    for (let r = 0; r < radius - 1; r += 0.24) wheel(spin + i * Math.PI / 3, r, front);
  }
  for (let a = 0; a < 2 * Math.PI; a += 0.3) wheel(a, 1.15, C.ink);
  wheel(0, 0, C.sand);

  if (m.w >= 12 && m.d >= 12) {
    const houseX = m.x + m.w - 4;
    const houseY = m.y + m.d - 4;
    const walls = shade(timber, L.left);
    pb.box(houseX, houseY, z, 4, 3, 5, timber,
      (u, v) => u >= 3 && u <= 5 && v <= 3 ? tunnel : walls,
      (u, v) => u >= 2 && u <= 3 && v >= 2 && v <= 3 ? m.active ? C.sand : C.dusk : shade(timber, L.right));
    rockBox(pb, houseX, houseY, z + 5, 4, 3, 1, metal);
    rockBox(pb, houseX, houseY + 1, z + 6, 4, 1, 1, metal);
  }
}

function drawCart(pb: PixelBuffer, x: number, y: number, gem: Color, z = 0, across = false): void {
  const point = (dx: number, dy: number, h: number, color: Color): void => {
    pb.point(x + (across ? dy : dx), y + (across ? dx : dy), z + h, color);
  };
  for (let dy = -0.65; dy < 1.2; dy += 0.2) {
    for (let dx = -0.85; dx < 1; dx += 0.2) {
      point(dx, dy, 2, C.dusk);
      point(dx, dy, 3, dx > 0.55 || dy > 0.88 ? rail : shade(gem, 0.78));
    }
  }
  for (const dy of [-0.35, 0.85]) point(0.8, dy, 1, C.ink);
  point(-0.35, 0.15, 4, gem);
  point(0.15, 0.45, 4, gem);
  point(0.15, 0.45, 5, shade(gem, 1.52));
  if (across) {
    point(-0.45, -0.2, 5, gem);
    point(0.35, -0.1, 4, gem);
    point(0.55, 0.35, 3, rail);
  }
}

function galleryCart(pb: PixelBuffer, m: MassView, edge: number, z: number): void {
  const start = m.x;
  const end = m.x + m.w;
  if (z > 0) {
    rockBox(pb, start, edge, z - 1, m.w, 3, 1, timber);
    for (let x = start + 1; x < end - 1; x += 4) {
      rockBox(pb, x, edge, z - 2, 1, 2, 1, C.soilDark);
      rockBox(pb, x, edge, z - 3, 1, 1, 1, C.soilDark);
    }
  }
  for (let x = start; x < end; x += 0.25) {
    if (Number.isInteger(x)) {
      for (let dy = 0.25; dy <= 2.5; dy += 0.25) pb.point(x, edge + dy, z, C.soilDark);
    }
    for (const dy of [0.75, 2.25]) pb.point(x, edge + dy, z + 0.25, rail);
  }
  const progress = m.active ? 0.5 - 0.5 * Math.cos(m.time * 1.9) : 0.2;
  drawCart(pb, start + 1.25 + (m.w - 2.5) * progress, edge + 1.5, crystal(m), z, true);
}

export const mine: Archetype = {
  id: 'mine',
  label: 'Crystal mine',
  palettes: PALETTES,
  cap: [5, 1],
  clearance: () => 70,

  inset(m, floor) {
    if (m.slot !== 0) return 0;
    return Math.min(Math.floor((m.w - 7) / 2), [0, 1, 1, 3, 4][floor] ?? 4);
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const wood = shade(timber, light + 0.08);
    const kind = (m.slot - 1) % 3;
    if (m.slot !== 0) {
      return (u, v) => {
        if (v === 0) return C.dusk;
        if (kind === 0 && v <= 5 && u % 14 >= 3 && u % 14 <= 10) {
          return v === 5 ? wood : v === 2 ? rail : tunnel;
        }
        if (kind === 1 && v >= 3 && v <= 5 && u % 8 >= 2 && u % 8 <= 5) {
          return v === 3 || u % 8 === 4 ? wood : m.active ? C.sand : shade(C.sand, 0.67);
        }
        if (kind === 2) return v < 3 && u % 9 > 1 ? tunnel : u % 6 === 0 ? metal : wall;
        return v % 2 === 0 ? wall : shade(wall, 0.83);
      };
    }

    const mid = portal(m, floor, face);
    const gem = crystal(m);
    const vein = shade(gem, 0.58);
    const glint = m.active && Math.sin(m.time * 5 + floor * 2 + face) > -0.35;
    const cart = m.active ? Math.round(2 * Math.sin(m.time * 3.2 + floor + face)) : 2;
    const arch = m.traits.chance(K.trim, 0.5);
    return (u, v) => {
      const d = u - mid;
      const edge = v >= 5 && arch ? 4 : 5;
      if (Math.abs(d) <= edge && v <= 6) {
        if (v === 6 || Math.abs(d) === edge) return v % 3 === 1 ? shade(wood, 0.75) : wood;
        const lit = m.active || (floor + face * 2) % 4 === 0;
        if (d === -2 && v === 4) return lit ? C.sand : wood;
        if (d === -2 && v === 5) return C.soilDark;
        if (v === 0) return d % 4 === 2 || d % 4 === -2 ? rail : C.soilDark;
        if (Math.abs(d - cart) <= 1) {
          if (v === 1) return metal;
          if (v === 2 && (d !== cart - 1 || glint)) return glint ? gem : vein;
        }
        if (d === 3 && v >= 2) return shade(wood, 0.5);
        if (v === 5 && d >= 0) return shade(wood, 0.56);
        return v <= 3 && d < -1 && lit ? shade(timber, 0.46) : tunnel;
      }
      const stratum = Math.floor((v + ((u + face * 4) % 13 >= 8 ? 2 : 0)) / 3);
      const facet = hash3(m.seed + floor * 7 + face, Math.floor((u - v * 0.6) / 6), stratum);
      const seam = (u + floor * 5 + face * 7) % 19 + v;
      if (Math.abs(d) >= 7 && v >= 1 && v <= 5 && seam >= 7 && seam <= 9) {
        return seam === 7 ? vein : seam === 9 && glint ? shade(gem, 1.45) : shade(gem, glint ? 1 : 0.75);
      }
      if (v === 7 && facet > 0.54) return shade(wall, 1.13);
      return shade(wall, facet < 0.28 ? 0.73 : facet < 0.62 ? 0.94 : 1.12);
    };
  },

  trim(pb, m, floor, z) {
    if (m.slot !== 0) return;
    const { x, y, w, d } = m;
    if (floor >= 2 && floor === Math.floor(m.built + 1e-4) - 1) {
      galleryCart(pb, m, y + d, z);
    }
    const tall = 3 + Math.floor(hash3(m.seed, floor, 71) * 4);
    const left = m.traits.chance(K.cornice, 0.5) === (floor % 2 === 0);
    const ledge = Math.max(2, Math.floor(Math.min(w, d) / 3));
    if (left) {
      rockBox(pb, x, y + d - 2, z, ledge, 3, tall - 1, shade(m.wall, 0.92));
      rockBox(pb, x + w - 2, y + d - 2, z, 2, 3, tall, shade(m.wall, 0.9));
      rockBox(pb, x + w - 1, y + d - 1, z + tall, 1, 2, 1, m.wall);
      rockBox(pb, x - 1, y + d - 3, z, 2, 3, 3, m.wall);
    } else {
      rockBox(pb, x + w - 2, y, z, 3, ledge, tall - 1, shade(m.wall, 0.92));
      rockBox(pb, x + w - 2, y + d - 2, z, 3, 2, tall, shade(m.wall, 0.9));
      rockBox(pb, x + w - 1, y + d - 1, z + tall, 2, 1, 1, m.wall);
      rockBox(pb, x + w - 3, y - 1, z, 3, 2, 3, m.wall);
    }
  },

  roof(pb, m, z) {
    const { x, y, w, d } = m;
    if (m.slot === 0) {
      pb.top(x, x + w, y, y + d, z, (a, b) =>
        shade(m.wall, hash3(m.seed, Math.floor((a + b) / 3), Math.floor(b / 2)) < 0.55 ? 1.14 : 0.97));
      const ridge = Math.max(2, Math.floor(w * 0.45));
      rockBox(pb, x, y, z, w - 1, 2, 3, shade(m.wall, 0.93));
      rockBox(pb, x, y + 2, z, ridge, 2, 2, m.wall);
      rockBox(pb, x + 1, y, z + 3, ridge, 2, 3, m.wall);
      rockBox(pb, x + 1, y, z + 6, Math.max(1, ridge - 1), 1, 2, m.wall);
      headframe(pb, m, z);
      return;
    }

    const kind = (m.slot - 1) % 3;
    if (kind === 1) {
      const roof = m.traits.chance(K.wingRoof, 0.5) ? hex('#855b48') : hex('#59475b');
      pyramid(pb, x, y, z, w, d, roof, 2);
      rockBox(pb, x + 1, y + 1, z + 2, 1, 1, 5, m.wall);
    } else if (kind === 2) {
      rockBox(pb, x, y, z, w, d, 2, metal);
      const size = Math.max(1, Math.min(w, d) - 2);
      const cx = x + 1 + Math.floor(size / 2);
      const cy = y + 1 + Math.floor(size / 2);
      const gem = crystal(m);
      rockBox(pb, x + 1, y + 1, z + 2, size, size, 1, shade(m.wall, 0.85));
      rockBox(pb, cx - 1, cy - 1, z + 3, 2, 2, 2, m.wall);
      rockBox(pb, cx, cy, z + 3, Math.min(2, size), Math.min(2, size), 1, shade(m.wall, 1.1));
      pb.point(cx, cy, z + 5, shade(gem, 0.8));
      pb.point(cx, cy, z + 6, gem);
      pb.point(cx + 0.75, cy + 1, z + 5, shade(gem, 1.32));
      pb.point(cx - 1, cy + 0.5, z + 5, shade(gem, 0.8));
    } else {
      pb.box(x, y, z, w, d, 1,
        (a) => shade(metal, (a - x) % 3 === 0 ? 1.2 : 1.04),
        shade(metal, L.left), shade(metal, L.right));
      if (w >= 5 && d >= 4) {
        rockBox(pb, x + 1, y + 1, z + 1, 2, d - 2, 1, shade(m.wall, 0.9));
      }
      for (let step = 0; step < d * 4; step++) {
        const at = step / 4;
        const h = z + 5 - 4 * at / d;
        for (let dx = 0; dx < 2; dx += 0.25) {
          const cleat = (step + (m.active ? Math.floor(m.time * 10) : 0)) % 6 < 2;
          pb.point(x + w - 2 + dx, y + at, h, dx === 0 || dx === 1.75 ? rail : cleat ? shade(m.wall, 1.3) : tunnel);
        }
      }
      for (const at of [0, Math.floor(d / 2)]) {
        rockBox(pb, x + w - 2, y + at, z + 1, 2, 1, at === 0 ? 4 : 2, metal);
      }
    }
  },

  ground(pb, s) {
    const dirt = s.traits.chance(K.hut, 0.5) ? hex('#a18466') : hex('#968077');
    drawGround(pb, s.bounds, [], {
      border: grass,
      yard: (x, y, h) => shade(dirt, h < 0.10 ? 0.88 : hash3(Math.floor(x / 3), Math.floor(y / 3), 32) < 0.3 ? 0.95 : 1),
    }, s.path);
  },

  props(pb, s) {
    drawLogs(pb, s.pile.x, s.pile.y);
    const m = s.masses.find((mass) => mass.slot === 0);
    if (m === undefined) return;
    drawSurroundings(pb, s, 0.42, (buffer, x, y) => {
      if (hash3(m.seed, x, y) < 0.33) drawPine(buffer, x, y);
      else {
        rockBox(buffer, x + 1, y + 1, 0, 3, 2, 2, m.wall);
        rockBox(buffer, x + 1, y + 1, 2, 2, 1, 1, m.wall);
      }
    });

    const x = m.x + portal(m, 0, 0) / 2;
    const start = m.y + m.d;
    const end = s.bounds.y1 - 2;
    for (let y = start; y < end; y += 0.25) {
      if (Number.isInteger(y)) {
        for (let dx = -1.25; dx <= 1.25; dx += 0.25) pb.point(x + dx, y, 0, C.soilDark);
      }
      for (const dx of [-0.75, 0.75]) pb.point(x + dx, y, 0.25, rail);
    }
    if (m.built > 0 && m.built < 3 - 1e-4) galleryCart(pb, m, end - 2, 0);
    const range = end - start - 2;
    if (range <= 0) return;
    for (let i = 0; i < (range > 9 ? 2 : 1); i++) {
      const phase = s.active ? s.time * 0.2 + i * 0.5 : 0.43 + i * 0.35;
      const progress = 1 - Math.abs(2 * (phase % 1) - 1);
      drawCart(pb, x, start + 0.5 + range * progress, crystal(m));
    }
  },
};
