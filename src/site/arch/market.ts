import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { flag, pyramid } from '../shapes';
import { K, type Traits } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.market.palette)({
  'red brick': coats('#b0604a', '#a05540', '#be705a', '#924b38', '#a85a45'),
  cream: coats('#eadfc2', '#dfd2b2', '#f1e8d0', '#d3c5a3', '#e5d9ba'),
  'green iron': coats('#5f8f72', '#548265', '#6c9c7f', '#497558', '#598a6c'),
  'blue iron': coats('#5f88ad', '#547b9f', '#6c95ba', '#496e92', '#5982a6'),
  terracotta: coats('#d08a62', '#c47d55', '#da9871', '#b67049', '#ca845c'),
  rose: coats('#dba9ac', '#cf9b9e', '#e5b8bb', '#c18d90', '#d6a3a6'),
  white: coats('#ecebe6', '#e0dfd9', '#f3f2ee', '#d4d3cc', '#e7e6e0'),
  'dark iron': coats('#4a5160', '#414855', '#545c6c', '#383e4a', '#464d5b'),
});
const RED = hex('#d0444c');
const BLUE = hex('#3f74c4');
const GREEN = hex('#3f9a64');
const YELLOW = hex('#eab63a');
const ORANGE = hex('#e8813a');
const AWNINGS = inOrder(CATALOG.market.awnings)<Color[]>({
  red: [RED],
  blue: [BLUE],
  green: [GREEN],
  yellow: [YELLOW],
  orange: [ORANGE],
  mixed: [RED, BLUE, YELLOW, GREEN],
});
const GOODS = [hex('#e0483c'), hex('#f2a53a'), hex('#8fc44a'), hex('#f4dc5a'), hex('#b06ac8')];
const PAVING: [Color, Color][] = [
  [hex('#cbbfa8'), hex('#bdb098')],
  [hex('#b9bdc4'), hex('#a9adb5')],
  [hex('#c99f82'), hex('#ba9074')],
];
/** Length of one shop front, in units. */
const SHOP = 3;

const awning = (t: Traits, i: number): Color => {
  const set = AWNINGS[t.pick(K.accent, AWNINGS.length)];
  return set[i % set.length];
};

/** A glass roof on iron ribs, following a profile across its width. Lit from below while work is going on. */
function glassRoof(pb: PixelBuffer, m: MassView, z: number, round: boolean): void {
  const glass = m.active ? hex('#ffe3a0') : hex('#a9dcea');
  const rib = shade(m.wall, 0.8);
  const half = m.w / 2;
  const rise = Math.min(14, Math.round(half * (round ? 1.5 : 1.1)));
  const height = (x: number): number => {
    const off = Math.abs(x + 0.5 - half) / half;
    return Math.max(1, Math.round(rise * (round ? Math.sqrt(Math.max(0, 1 - off * off)) : 1 - off)));
  };
  for (let i = 0; i < m.w; i++) {
    const h = height(i);
    const tone = 1 + (half - i) / (half * 9);
    pb.box(
      m.x + i,
      m.y,
      z,
      1,
      m.d,
      h,
      (_x, y) => ((y - m.y) % 3 === 0 ? rib : shade(glass, tone)),
      // The gable end: panes fanned between iron.
      (_u, v) => (v === h - 1 || i % 3 === 0 || v % 4 === 3 ? rib : shade(glass, L.left)),
      (u, _v) => (u % 6 === 5 ? rib : shade(glass, L.right + 0.12)),
    );
  }
}

/** A stall: a striped canopy over a table of goods, 3 x 2 units. */
function stall(pb: PixelBuffer, x: number, y: number, color: Color, seed: number): void {
  const heap = (u: number, v: number): Color => GOODS[Math.floor(hash3(seed, u >> 1, v >> 1) * GOODS.length)];
  pb.box(x, y, 0, 3, 2, 3, heap, (_u, v) => (v === 2 ? shade(C.dirt, 1) : shade(C.soil, L.left)), shade(C.soil, L.right));
  for (const [px, py] of [[x, y + 2], [x + 3, y + 2], [x + 3, y]]) {
    for (let k = 0; k < 7; k++) pb.point(px, py, k, C.soilDark);
  }
  const stripe = (u: number): Color => ((u >> 1) % 2 === 0 ? color : C.white);
  pb.box(x, y, 7, 3, 2, 2, (cx) => ((cx - x) % 2 === 0 ? color : C.white), (u) => shade(stripe(u), L.left), (u) => shade(stripe(u), L.right + 0.1));
}

/** A market hall: shop fronts under striped awnings, a glass roof, and stalls outside. More of them open while work is going on. */
export const market: Archetype = {
  id: 'market',
  label: 'Market hall',
  palettes: PALETTES,
  cap: [3, 2],
  clearance: () => 44,

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const trim = shade(m.wall, light * 0.78);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const glass = shade(C.teal, light);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    const share = m.active ? 0.9 : 0.45;
    const arched = t.chance(K.window, 0.5);
    const sign = t.pick(K.trim, 3);

    return (u, v) => {
      const dx = u - door;
      if (dx >= -4 && dx < 4 && v <= 5) return dx === -4 || dx === 3 || v === 5 ? trim : dx === -1 || dx === 0 ? C.dusk : lit;
      const k = u % 6;
      if (floor === 0) {
        // Shop windows, with the goods on show.
        if (v === 0) return trim;
        if (k === 0) return wall;
        if (v >= 6) return wall;
        const open = hash3(m.seed, (u / 6) | 0, face) < share;
        if (v <= 2 && open) return shade(GOODS[Math.floor(hash3(m.seed, u >> 1, face + 5) * GOODS.length)], light);
        return open ? lit : glass;
      }
      if (v === 0) return sign === 0 ? trim : sign === 1 ? shade(C.white, light) : shade(awning(t, 0), light);
      if (k >= 1 && k <= 4 && v >= 2 && v <= 6) {
        if (arched && v === 6 && (k === 1 || k === 4)) return wall;
        return hash3(m.seed, floor * 64 + ((u / 6) | 0), face) < share * 0.8 ? lit : glass;
      }
      return wall;
    };
  },

  trim(pb, m, floor, z) {
    if (floor !== 0) return;
    // Awnings over the shop fronts, on both faces, sloping out.
    const t = m.traits;
    const y1 = m.y + m.d;
    const x1 = m.x + m.w;
    const stripe = (color: Color, light: number) => (u: number): Color => shade((u >> 1) % 2 === 0 ? color : C.white, light);
    for (let i = 0; i * SHOP < m.w; i++) {
      const x = m.x + i * SHOP;
      const color = awning(t, i + m.slot);
      // The way in stays clear.
      if (m.door >= 0 && Math.abs(2 * (x - m.x) + SHOP - m.door) < 6) continue;
      pb.box(x, y1, z + FH - 3, SHOP, 1, 2, (cx) => stripe(color, 1)(2 * (cx - x)), stripe(color, L.left), stripe(color, L.right));
    }
    for (let i = 0; i * SHOP < m.d; i++) {
      const y = m.y + i * SHOP;
      const color = awning(t, i + m.slot + 1);
      pb.box(x1, y, z + FH - 3, 1, SHOP, 2, (_cx, cy) => stripe(color, 1)(2 * (cy - y)), stripe(color, L.left), stripe(color, L.right));
    }
  },

  roof(pb, m, z) {
    const t = m.traits;
    const kind = t.pick(K.roof, 3);
    pb.box(m.x, m.y, z, m.w, m.d, 1, m.wall, shade(m.wall, L.left * 0.8), shade(m.wall, L.right * 0.8));
    if (m.slot !== 0) {
      if (t.unit(K.wingRoof, m.slot) < 0.6) glassRoof(pb, m, z + 1, kind !== 1);
      else pyramid(pb, m.x, m.y, z + 1, m.w, m.d, shade(awning(t, m.slot), 0.85), 1);
      return;
    }
    glassRoof(pb, m, z + 1, kind !== 1);
    if (kind !== 2) return;
    // A clock tower at the front corner.
    const x = m.x + m.w - 4;
    const y = m.y + m.d - 4;
    const top = z + 18;
    const clock = (light: number) => (u: number, v: number): Color => {
      const du = u - 3.5;
      const dv = v - 12.5;
      if (du * du + dv * dv > 9.5) return v % 6 === 0 ? shade(m.wall, light * 0.8) : shade(m.wall, light);
      return (u === 3 && v >= 12 && v <= 14) || (v === 12 && u >= 3 && u <= 5) ? C.ink : shade(C.white, light + 0.1);
    };
    pb.box(x, y, z, 4, 4, 18, m.wall, clock(L.left), clock(L.right));
    const peak = top + pyramid(pb, x, y, top, 4, 4, shade(awning(t, 0), 0.9), 4);
    flag(pb, x + 2, y + 2, peak, awning(t, 1), m.time, 6);
  },

  ground(pb, s, pads) {
    const [a, b] = PAVING[s.traits.pick(K.hut, PAVING.length)];
    const bond = s.traits.chance(K.cornice, 0.5);
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        yard: (x, y, h) => {
          if (h > 0.97) return shade(a, 1.1);
          return bond ? ((x >> 1) + (y >> 1)) % 2 === 0 ? a : b : (x + (y >> 1) * 2) % 4 === 0 || y % 2 === 0 ? b : a;
        },
        walk: () => C.concrete,
      },
      s.path,
    );
  },

  props(pb, s) {
    const t = s.traits;
    const b = s.bounds;
    drawSurroundings(pb, s, 0.2, drawTree);
    drawCrates(pb, s.pile.x, s.pile.y);
    // Stalls along the right-hand side of the square, and a few by the front.
    let n = 0;
    const place = (x: number, y: number): void => {
      n++;
      if (t.unit(K.stack, n) < (s.active ? 0.95 : 0.6)) stall(pb, x, y, awning(t, n), t.seed + n);
    };
    for (let y = s.hut.y - 2; y <= s.hut.y + 6; y += 4) place(s.hut.x - 1, y);
    for (let x = 18; x + 3 < b.x1 - 11; x += 5) place(x, b.y1 - 8);
  },
};
