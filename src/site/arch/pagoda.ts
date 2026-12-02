import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawLogs, drawSurroundings } from '../draw-props';
import { C, L } from '../palette';
import { pyramid } from '../shapes';
import { K } from '../traits';

const tones = (...colors: string[]): Color[] => colors.map(hex);

// The panels between the posts, one color per building.
const PALETTES = inOrder(CATALOG.pagoda.palette)({
  vermilion: tones('#f0e6d2', '#e8dcc4', '#f5eddc', '#dfd2b8', '#ece1cb'),
  'dark timber': tones('#8a6a50', '#7d5f47', '#96755a', '#70543e', '#84654c'),
  'natural wood': tones('#d9b98a', '#cfae7e', '#e2c498', '#c4a272', '#d4b384'),
  'white and black': tones('#f2f0ea', '#e6e4dd', '#f7f5f0', '#dbd9d1', '#edebe4'),
  jade: tones('#cfe0cb', '#c1d5bd', '#dbe9d8', '#b3c9af', '#c8dbc4'),
  indigo: tones('#c9cfe4', '#bbc2da', '#d6dbec', '#adb5d0', '#c2c9df'),
  plum: tones('#e6d0da', '#dbc2ce', '#efdde5', '#cfb4c1', '#e0c9d4'),
  golden: tones('#ecc66a', '#e0b858', '#f3d383', '#d3aa48', '#e7bf61'),
});
/** Posts and railings, in the order of the palettes. */
const POSTS = tones('#c23b2e', '#4a3226', '#8a5f38', '#2c2f3b', '#2f7d5a', '#34457f', '#7a3f5e', '#a23a2c');
const ROOFS = inOrder(CATALOG.pagoda.roof)({
  slate: hex('#56657c'),
  green: hex('#3f7d62'),
  blue: hex('#3a62a0'),
  brown: hex('#7a4f38'),
  black: hex('#474c60'),
  gold: hex('#d8a13c'),
});
const CROWNS = inOrder(CATALOG.pagoda.trees)<[Color, Color, Color]>({
  blossom: [hex('#f7b7cb'), hex('#ee94b1'), hex('#cf6f93')],
  green: [C.leaf, C.green, C.teal],
  autumn: [hex('#f0a040'), hex('#d96a34'), hex('#a8442f')],
});
const GOLD = hex('#f0c050');

/** An overhanging roof edge around a floor, its corners turned up. */
function eaves(pb: PixelBuffer, x: number, y: number, z: number, w: number, d: number, roof: Color): void {
  pb.box(x - 1, y - 1, z, w + 2, d + 2, 1, shade(roof, 1.12), shade(roof, L.left * 0.8), shade(roof, L.right * 0.8));
  const tip = shade(roof, 1.2);
  for (const [cx, cy] of [[x - 1, y + d + 0.5], [x + w + 0.5, y + d + 0.5], [x + w + 0.5, y - 1]]) {
    pb.point(cx, cy, z + 1, tip);
    pb.point(cx, cy, z + 2, tip);
  }
}

/** A stone lantern, lit while work is going on. */
function lantern(pb: PixelBuffer, x: number, y: number, lit: boolean): void {
  const stone = C.concrete;
  pb.box(x, y, 0, 1, 1, 3, stone, shade(stone, L.left), shade(stone, L.right));
  pb.box(x, y, 3, 1, 1, 2, stone, lit ? C.sand : C.dusk, lit ? shade(C.sand, 0.9) : C.dusk);
  pb.box(x, y, 5, 1, 1, 1, C.mist, shade(C.mist, L.left), shade(C.mist, L.right));
}

/** A pagoda: storey on storey, each smaller than the last, each under its own eaves. */
export const pagoda: Archetype = {
  id: 'pagoda',
  label: 'Pagoda',
  palettes: PALETTES,
  cap: [9, 2],
  clearance: () => 48,

  // Drawn in evenly, down to a small top storey.
  inset(m, floor) {
    if (m.slot !== 0) return 0;
    const floors = Math.max(1, Math.round(m.target));
    return Math.floor((floor * Math.max(0, m.w - 7)) / 2 / floors);
  },

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const width = 2 * (face === 0 ? m.w : m.d);
    const margin = ((width - 2) % 6) >> 1;
    const post = shade(POSTS[t.pick(K.palette, POSTS.length)], light);
    const panel = shade(m.wall, light);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const dark = shade(C.dusk, light);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    const share = m.active ? 0.8 : 0.35;
    // Screens: a lattice, plain paper, or a round window.
    const screen = t.pick(K.window, 3);

    return (u, v) => {
      const dx = u - door;
      if (dx >= -3 && dx < 3 && v <= 5) return v === 5 || dx === -3 || dx === 2 ? post : dark;
      if (v === 0) return floor === 0 ? shade(C.concrete, light) : post;
      const k = (((u - margin) % 6) + 6) % 6;
      if (k < 2) return k === 0 ? post : shade(post, 0.86);
      if (v >= 2 && v <= 4) {
        if (screen === 2 && v !== 3 && (k === 2 || k === 5)) return panel;
        if (screen === 0 && v === 3 && k % 2 === 0) return post;
        return hash3(m.seed, floor * 64 + (((u - margin) / 6) | 0), face) < share ? lit : dark;
      }
      return v === 1 ? post : panel;
    };
  },

  trim(pb, m, floor, z) {
    // The top storey's eaves belong to the roof.
    if (floor >= Math.round(m.target) - 1) return;
    eaves(pb, m.x, m.y, z + FH - 1, m.w, m.d, ROOFS[m.traits.pick(K.roofColor, ROOFS.length)]);
  },

  roof(pb, m, z) {
    const roof = ROOFS[m.traits.pick(K.roofColor, ROOFS.length)];
    eaves(pb, m.x, m.y, z - 1, m.w, m.d, roof);
    const top = z + pyramid(pb, m.x, m.y, z, m.w, m.d, roof, m.slot === 0 && m.w < 12 ? 2 : 1);
    if (m.slot !== 0) return;
    // The spire, with its rings.
    const cx = m.x + (m.w >> 1);
    const cy = m.y + (m.d >> 1);
    for (let k = 0; k < 11; k++) {
      pb.point(cx, cy, top + k, GOLD);
      if (k % 3 === 1 && k < 9) {
        pb.point(cx + 0.5, cy, top + k, GOLD);
        pb.point(cx, cy + 0.5, top + k, GOLD);
      }
    }
  },

  ground(pb, s, pads) {
    const garden = s.traits.pick(K.hut, 3);
    const sand = hex('#e6dcc4');
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        yard: (_x, y, h) => {
          // Raked sand, a moss garden, or a lawn.
          if (garden === 0) return y % 3 === 0 ? shade(sand, 0.9) : sand;
          if (garden === 1) return h < 0.3 ? shade(C.green, 0.85) : h > 0.94 ? C.mist : C.green;
          return h < 0.06 ? C.lime : h > 0.93 ? C.green : C.leaf;
        },
        // Stepping stones.
        walk: (_x, y) => (y % 3 === 0 ? shade(C.green, 0.9) : C.concrete),
      },
      s.path,
    );
  },

  props(pb, s) {
    const [top, left, right] = CROWNS[s.traits.pick(K.snow, CROWNS.length)];
    const fleck = (a: Color, b: Color) => (u: number, v: number): Color => (hash3(u, v, 9) < 0.2 ? b : a);
    drawSurroundings(pb, s, 0.8, (buffer, x, y) => {
      buffer.box(x + 1, y + 1, 0, 1, 1, 4, C.soilDark, shade(C.soil, L.left), C.soilDark);
      buffer.box(x, y, 4, 3, 3, 3, top, fleck(left, top), fleck(right, left));
      buffer.box(x + 1, y + 1, 7, 1, 1, 2, top, left, right);
    });
    drawLogs(pb, s.pile.x, s.pile.y);
    if (s.path !== null) {
      lantern(pb, s.path.x0 - 2, s.path.y0 + 4, s.active);
      lantern(pb, s.path.x1 + 1, s.path.y0 + 4, s.active);
    }
  },
};
