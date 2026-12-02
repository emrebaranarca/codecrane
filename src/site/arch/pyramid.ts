import { hash3 } from '../../engine/hash';
import { hex, shade, SKIP, type Color, type PixelBuffer } from '../../engine/pixels';
import { FH, type Archetype, type MassView, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround } from '../draw-ground';
import { drawBricks, drawPine, drawSurroundings } from '../draw-props';
import { C, L } from '../palette';
import { masonry, turned } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.pyramid.palette)({
  sandstone: coats('#d9ad71', '#c99c62', '#d6b987', '#b88c61', '#e4bf88'),
  ochre: coats('#c99351', '#d2a364', '#b9854e', '#dfb273', '#ce9957'),
  terracotta: coats('#b77457', '#c58766', '#ac684f', '#d09373', '#bf7f60'),
  limestone: coats('#d4c6ac', '#e0d3b9', '#bdb39c', '#cec3ae', '#dbcbb3'),
  'rose stone': coats('#c89385', '#d6a699', '#b48278', '#cd9a88', '#d0a899'),
  'mossy stone': coats('#9e9f7c', '#b0ad86', '#898e70', '#b9b190', '#a7a488'),
  slate: coats('#969cac', '#a3a7b1', '#838d9c', '#abadb8', '#9097a6'),
  travertine: coats('#e0bb95', '#d4aa87', '#c6a488', '#e7c7a2', '#daba9c'),
});
const GLOWS = inOrder(CATALOG.pyramid.glyphs)({
  amber: hex('#ffd272'),
  cyan: hex('#70f9f1'),
  jade: hex('#a5f687'),
  violet: hex('#ce9fff'),
  rose: hex('#ff9fbd'),
});
const LANDS = inOrder(CATALOG.pyramid.land)({
  desert: coats('#d3b27e', '#ecd09c', '#966b48'),
  jungle: coats('#69804f', '#829961', '#594738'),
  snow: coats('#c5dce0', '#e7f0eb', '#788895'),
  savanna: coats('#ad9b58', '#c7b875', '#7b6445'),
});
const GLYPHS = [
  ['010', '111', '010'],
  ['101', '111', '101'],
  ['110', '010', '011'],
  ['111', '101', '010'],
];

function stone(pb: PixelBuffer, x: number, y: number, z: number, w: number, d: number, h: number, c: Color): void {
  pb.box(x, y, z, w, d, h, shade(c, 1.12), shade(c, L.left), shade(c, L.right));
}

function excavation(s: Scene) {
  return {
    x: s.bounds.x1 - 13,
    y: s.bounds.y1 - 12,
    spacing: s.traits.chance(K.cornice, 0.5) ? 3 : 4,
  };
}

function glow(m: MassView): Color {
  return GLOWS[m.traits.pick(K.accent, GLOWS.length)];
}

function torch(pb: PixelBuffer, x: number, y: number, z: number, time: number): void {
  for (let k = 0; k < 4; k++) pb.point(x, y, z + k, C.soilDark);
  pb.point(x, y, z + 4, C.orange);
  pb.point(x + 0.5, y, z + 4, C.sand);
  pb.point(x + (Math.floor(time * 8) % 2) * 0.5, y, z + 5, C.sand);
}

function palm(pb: PixelBuffer, x: number, y: number): void {
  const h = 10 + Math.floor(hash3(x, y, 17) * 5);
  for (let z = 0; z < h; z++) {
    pb.point(x + 1 + z / h, y + 2, z, z % 3 === 0 ? C.dirt : C.soil);
  }
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1], [0.7, -0.7], [-0.7, 0.7]]) {
    for (let k = 0; k <= 2; k += 0.25) {
      const z = h + 1 - k * k;
      pb.point(x + 2 + dx * k, y + 2 + dy * k, z, C.green);
      pb.point(x + 2.5 + dx * k, y + 2 + dy * k, z, C.leaf);
    }
  }
}

function shrine(pb: PixelBuffer, m: MassView, z: number): void {
  const { x, y, w, d, wall } = m;
  const width = Math.min(w, m.traits.chance(K.roof, 0.5) ? 5 : 4);
  const depth = Math.min(d, 4);
  const sx = x + Math.floor((w - width) / 2);
  const sy = y + Math.floor((d - depth) / 2);
  stone(pb, sx, sy, z, width, depth, 2, shade(wall, 0.83));
  pb.box(sx, sy, z + 2, width, depth, 7, wall, (u, v) => {
    const mid = Math.abs(u - width + 0.5);
    if (mid < (v < 5 ? 2 : 1) && v < 6) return C.ink;
    return shade(wall, u % 2 === 0 ? 0.78 : L.left);
  }, shade(wall, L.right));
  stone(pb, sx, sy, z + 9, width, depth, 2, shade(wall, 1.2));
  stone(pb, sx + 1, sy + 1, z + 11, width - 2, depth - 2, 2, wall);

  const color = glow(m);
  const cx = sx + width / 2;
  const cy = sy + depth / 2;
  pb.point(cx, cy, z + 13, shade(color, 0.63));
  if (m.active) {
    const height = 9 + Math.floor(3 * (1 + Math.sin(m.time * 5)));
    for (let k = 0; k < height; k++) {
      pb.point(cx, cy, z + 13 + k, shade(color, k < height - 3 ? 1.35 : 0.83));
      if (k >= height - 4) continue;
      pb.point(cx + 0.5, cy, z + 13 + k, color);
      if (k < height / 2) pb.point(cx, cy + 0.5, z + 13 + k, shade(color, 0.81));
    }
  }
}

function statue(pb: PixelBuffer, m: MassView, z: number): void {
  const r = Math.min(3, (Math.min(m.w, m.d) - 1) / 2);
  const x = m.x + m.w - r;
  const y = m.y + m.d - r;
  stone(pb, m.x, m.y, z, Math.max(1, m.w - Math.ceil(r)), m.d, 4, shade(m.wall, 0.93));
  turned(pb, x, y, (k) => ({
    r: r * Math.sqrt(Math.max(0, 1 - ((k - 0.42) / 0.58) ** 2)),
    z: z + 13 * k,
  }), 34, (angle, at) => {
    const h = at - z;
    const face = Math.abs(angle - 0.19);
    if (face < 0.17 && h > 8.5 && h < 10) return shade(m.wall, 1.25);
    if (face > 0.04 && face < 0.14 && h > 7 && h < 8.5) return shade(m.wall, 0.45);
    if (face < 0.1 && h > 3 && h < 4.2) return shade(m.wall, 0.52);
    return m.wall;
  });
  for (let k = 0; k < 3; k++) pb.point(x + r * 0.41, y + r * 1.02, z + 5 + k, shade(m.wall, 1.15));
}

export const pyramid: Archetype = {
  id: 'pyramid',
  label: 'Ancient dig',
  palettes: PALETTES,
  cap: [5, 1],
  clearance: () => 42,

  inset(m, floor) {
    if (m.slot !== 0) return 0;
    return Math.min(floor * (m.w >= 17 ? 2 : 1), Math.floor((Math.min(m.w, m.d) - 5) / 2));
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const seam = shade(wall, 0.67);
    const stonework = masonry(m.seed + face, wall, shade(wall, 0.9), seam, 4, 7);
    const glyph = glow(m);
    const pattern = m.traits.pick(K.trim, GLYPHS.length);
    const recessed = m.traits.chance(K.window, 0.65);
    const [earth, sand] = LANDS[m.traits.pick(K.hut, LANDS.length)];
    const width = 2 * (face === 0 ? m.w : m.d);
    return (u, v) => {
      if (m.slot === 1) {
        const drift = 1 + Math.floor(hash3(m.seed, Math.floor(u / 4), face) * 3);
        if (v < drift) return shade(v === drift - 1 ? sand : earth, light);
        if (v < 7 && u % 6 >= 3) return shade(wall, 0.39);
        if (u % 6 === 1) return shade(wall, 1.13);
      }
      if (m.slot === 2 && face === 0 && u >= 2 && u <= 4 && v < 6) return shade(wall, 0.38);
      if (m.slot === 3 || m.slot === 4) {
        if (v > 1 && v < 7 && Math.abs(u - width / 2) <= 2) return shade(wall, 0.36);
        if (u % 4 === 0) return seam;
      }
      const block = Math.floor(u / 5);
      if (m.slot === 0 && v >= 4) {
        if (v === 4) return seam;
        const mark = GLYPHS[(pattern + block + face) % GLYPHS.length];
        if (mark[v - 5][u % 5 - 1] === '1') {
          const pulse = (m.time * 9) % 36;
          const step = floor * 6 + Math.floor(block * 25 / width);
          return m.active && (pulse - step + 36) % 36 < 10 ? glyph : shade(glyph, 0.34);
        }
      }
      if (recessed && hash3(m.seed, block + face * 13, floor) < 0.15 && v <= 2 && u % 5 < 3) return shade(wall, 0.44);
      return stonework(u, v);
    };
  },

  trim(pb, m, floor, z) {
    if (m.slot !== 0) return;
    const { x, y, w, d, wall } = m;
    pb.top(x, x + w, y, y + d, z + FH, (cx, cy) =>
      hash3(m.seed, cx >> 1, cy >> 1) < 0.24 ? shade(wall, 0.9) : shade(wall, 1.14),
    );
    const width = Math.min(w - 2, Math.max(3, Math.round(w * 0.34)));
    const stair = x + Math.floor((w - width) / 2);
    for (let step = 0; step < 4; step++) {
      const front = y + d + (floor === 0 ? 3 : 2) - step;
      pb.box(stair, y + d - 2, z + step * 2, width, front - (y + d - 2), 2,
        (cx) => shade(wall, cx === stair || cx === stair + width - 1 ? 0.84 : 1.23),
        (u, v) => shade(wall, u === 0 || u === 2 * width - 1 ? 0.72 : v === 1 ? 1.06 : 0.83),
        shade(wall, 0.6));
    }
    pb.top(stair, stair + width, y + d - 3, y + d - 1, z + FH, (cx) =>
      shade(wall, cx === stair || cx === stair + width - 1 ? 0.84 : 1.23),
    );
    if (m.traits.unit(K.extras, floor + 8) < 0.7) {
      for (let leaf = 0; leaf < 5; leaf++) {
        pb.point(x + 0.5 + leaf / 2, y + d, z + FH + (leaf % 3), leaf % 2 === 0 ? C.leaf : C.teal);
      }
    }
  },

  roof(pb, m, z) {
    const { x, y, w, d, wall } = m;
    pb.top(x, x + w, y, y + d, z, shade(wall, 1.1));
    if (m.slot === 0) {
      shrine(pb, m, z);
    } else if (m.slot === 1) {
      stone(pb, x, y, z, w, d, 2, wall);
      stone(pb, x + 1, y + 1, z + 2, w - 2, d - 2, 2, shade(wall, 0.88));
    } else if (m.slot === 2) {
      statue(pb, m, z);
    } else {
      const canvas = m.traits.chance(K.wingRoof, 0.5) ? hex('#e9dfb9') : hex('#e4b281');
      const rise = (offset: number) => 1 + Math.floor(Math.min(offset, d - offset) * 1.35);
      pb.right(x + w, y, y + d, z, z + rise(d / 2), (u, v) =>
        v < rise(u / 2) ? shade(canvas, u % 6 === 0 ? 0.52 : 0.72) : SKIP,
      );
      for (let dy = 0; dy < d; dy += 0.25) {
        const light = dy < d / 2 ? 1.12 : 0.92;
        for (let dx = 0; dx < w; dx += 0.25) {
          const stripe = Math.floor(dx) % 4 === 0;
          pb.point(x + dx, y + dy, z + rise(dy), shade(canvas, stripe ? light * 0.78 : light));
        }
      }
    }
  },

  ground(pb, s, _pads) {
    const [earth, sand, soil] = LANDS[s.traits.pick(K.hut, LANDS.length)];
    const surface = (x: number, y: number, h: number) =>
      h > 0.92 || hash3(x >> 2, y >> 2, 3) < 0.25 ? sand : earth;
    const { x, y, spacing } = excavation(s);
    const digging = s.masses.some((m) => m.slot === 0 && m.built >= 1);
    const end = x + spacing * 2;
    // Exposed soil continues up to the ruins, including where a floor is still being built.
    drawGround(pb, s.bounds, [], {
      border: surface,
      yard: (cx, cy, h) => {
        if (digging && cx >= x && cx < end && cy >= y && cy < y + 2) return SKIP;
        return surface(cx, cy, h);
      },
      side: (light) => (_u, v) => shade(v > 3 ? earth : soil, light),
    });
    if (digging) {
      pb.top(x, end, y, y + 2, -2, shade(soil, 0.78));
      pb.left(x, end, y, -2, 0, soil);
      pb.right(x, y, y + 2, -2, 0, shade(soil, 0.85));
    }
  },

  props(pb, s) {
    const land = s.traits.pick(K.hut, LANDS.length);
    drawSurroundings(pb, s, land === 1 ? 0.8 : 0.25, land === 2 ? drawPine : palm);
    drawBricks(pb, s.pile.x, s.pile.y);
    const main = s.masses.find((m) => m.slot === 0);
    if (main === undefined || main.built < 1) return;

    const [, sand] = LANDS[land];
    const { x, y, spacing } = excavation(s);
    const string = shade(C.white, 0.93);
    const end = spacing * 2;
    for (let i = 0; i <= 2; i++) {
      const cross = i * spacing;
      for (let k = 0; k <= end; k += 0.25) {
        pb.point(x + cross, y + k, 1, string);
        pb.point(x + k, y + cross, 1, string);
      }
      for (let j = 0; j <= 2; j++) {
        for (let z = 0; z <= 2; z++) pb.point(x + cross, y + j * spacing, z, C.soilDark);
      }
    }
    for (let k = 0; k <= spacing + 1; k += 0.25) {
      const base = k < 0.75 || k > spacing;
      for (let a = 0; a < 12; a++) {
        const angle = a * Math.PI / 6;
        const r = base ? 0.82 : 0.58;
        pb.point(x + 1 + k, y + 1 + r * Math.cos(angle), r * 1.6 * Math.sin(angle), shade(main.wall, a < 6 ? 1.1 : 0.72));
      }
    }
    stone(pb, x + 1, y + 3, 0, 2, 1, 2, main.wall);
    stone(pb, x + 3, y + 3, 0, 1, 1, 1, shade(main.wall, 0.82));
    torch(pb, x - 1, y + spacing * 2, 0, s.active ? s.time : 0);
    if (s.active) {
      torch(pb, x + spacing * 2 + 1, y, 0, s.time + 0.4);
      for (let i = 0; i < 7; i++) {
        const p = (s.time * 0.7 + i / 7) % 1;
        pb.point(x + i % 3 + p * 3, y + spacing * 2 - i % 4, 2 + p * 9, shade(sand, 1.22));
      }
    }
  },
};
