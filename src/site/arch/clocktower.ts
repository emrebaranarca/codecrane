import { type Color, type PixelBuffer, hex, shade, SKIP } from '../../engine/pixels';
import { FH, type Archetype, type MassView } from '../archetype';
import { CATALOG, inOrder, K } from '../catalog';
import { drawGround } from '../draw-ground';
import { drawCrates, drawPine, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { disc, pyramid, turned } from '../shapes';

const fields = CATALOG.clocktower;
const palettes = inOrder(fields.palette)({
  limestone: ['#bfaa8c', '#a56c51', '#c5b499', '#a77352', '#a7927b'],
  brick: ['#ac6552', '#90473e', '#bea285', '#c88550', '#a96b55'],
  sage: ['#9ea994', '#768f7c', '#ccc7a2', '#a77e59', '#818875'],
  slate: ['#8195a3', '#69758e', '#a7b6b8', '#8f7061', '#8d9a9e'],
  rose: ['#c49696', '#935b69', '#ddbdad', '#a4717f', '#b78d84'],
  ochre: ['#c69961', '#ae7540', '#d1ba8c', '#9c6559', '#be936b'],
  granite: ['#8e8890', '#685d69', '#bcb1aa', '#8e6658', '#95878f'],
  ivory: ['#e0cfaf', '#a9a387', '#d7c9ad', '#b28a64', '#adad99'],
}).map((family) => family.map(hex));

const dials = inOrder(fields.dial)({
  porcelain: [hex('#ffedc5'), C.ink],
  midnight: [C.navy, C.white],
  jade: [hex('#80d3b7'), C.ink],
  burgundy: [hex('#803849'), C.white],
  honey: [hex('#e5aa4f'), C.ink],
});
const tops = inOrder(fields.top)({ spire: 'spire', dome: 'dome', 'open belfry': 'open', stepped: 'stepped' });
const brass = hex('#d79a45');
const copper = hex('#397a75');
const glass = hex('#24424d');
const tau = Math.PI * 2;

const motion = (m: MassView) => m.active ? m.time : 0;

function hand(x: number, y: number, angle: number, length: number, width: number): boolean {
  const along = x * Math.sin(angle) + y * Math.cos(angle);
  const across = x * Math.cos(angle) - y * Math.sin(angle);
  return along >= -1 && along <= length && Math.abs(across) < width;
}

function clock(m: MassView, face: 0 | 1, width: number, height: number) {
  const [paper, ink] = dials[m.traits.pick(K.accent, dials.length)];
  const light = face === 0 ? L.left : L.right;
  const diameter = width <= 18 ? Math.min(width - 3, height / 1.25 - 1) : Math.min(width - 4, height / 1.45 - 1);
  const radius = diameter / 2;
  const minute = m.traits.unit(K.rotate) * tau + motion(m) * 3.6;
  const hour = minute / 12 + 1.6;
  const wall = shade(m.wall, light);
  const molding = shade(m.wall, light + 0.19);
  const rim = shade(brass, light);
  const faceColor = shade(paper, face === 0 ? 1 : 0.84);
  return (u: number, v: number) => {
    const x = u - (width - 1) / 2;
    const y = v - (height - 1) / 2 - x * (face === 0 ? 0.5 : -0.5);
    const r = Math.hypot(x, y);
    if (r > radius + 1) return v === 0 || v === height - 1 || u % (width - 1) === 0 ? molding : wall;
    if (r > radius + 0.35) return shade(rim, 0.63);
    if (r > radius - 0.5) return rim;
    if (r < 1.3 || hand(x, y, hour, radius * 0.55, 0.85) || hand(x, y, minute, radius * 0.77, 0.55)) return ink;
    const tick = Math.atan2(x, y) * 6 / Math.PI;
    if (r > radius - 2.3 && Math.abs(tick - Math.round(tick)) < 0.24) return ink;
    return faceColor;
  };
}

function gear(x: number, y: number, radius: number, turn: number): Color {
  const r = Math.hypot(x, y);
  const angle = Math.atan2(y, x) - turn;
  if (r > radius || (r > radius - 1.3 && Math.cos(angle * 9) < 0)) return SKIP;
  if (r < 1.35) return C.sand;
  if (r > radius - 2.4 || Math.abs(Math.sin(angle * 2)) * r < 1.35) return brass;
  return SKIP;
}

function shaft(m: MassView, floor: number, face: 0 | 1, width: number, wall: Color, edge: Color) {
  const base = Math.min(m.w, m.d) > 9 ? FH : 0;
  const tall = Math.max(1, Math.min(Math.round(m.built * FH), m.target * FH) - base);
  const margin = Math.floor(width * 0.16) + (m.traits.chance(K.window, 0.5) ? 0 : 1);
  const lit = shade(glass, face === 0 ? 1 : 0.8);
  const glint = shade(m.traits.chance(K.glass, 0.5) ? C.mist : C.teal, 0.66);
  const pitch = tall / Math.max(1, Math.round(tall / 13));
  const bob = Math.min(tall - 4, Math.max(3, Math.round(tall * 0.34)));
  const turn = motion(m) * 2.2;
  const swing = Math.sin(motion(m) * 4) * Math.min(0.23, width / (tall * 4));
  return (u: number, v: number) => {
    const z = floor * FH + v - base;
    if (u < margin || u >= width - margin) return u === margin - 1 || u === width - margin || v === 0 ? edge : wall;
    if (z === 0 || z === tall - 1) return edge;
    if (face === 1) {
      const drop = tall - z - 2;
      const x = u - (width - 1) / 2 - drop * swing;
      if (Math.hypot(x, z - bob) < 3.4) return x < 0 ? C.sand : brass;
      if (z >= bob && drop >= 0 && Math.abs(x) < 0.8) return C.sand;
    } else {
      const row = Math.floor((z + 0.5) / pitch);
      const side = row % 2 === 0 ? 1 : -1;
      const shift = Math.min(4, (width - 2 * margin) / (width === 20 ? 9 : 6));
      const x = u - (width - 1) / 2 - side * shift;
      const y = z + 0.5 - (row + 0.5) * pitch - x * 0.14;
      const metal = gear(x, y, Math.min(pitch * 0.5, (width - 2 * margin) / 2 - shift), side * (turn + row * 0.17));
      if (metal !== SKIP) return metal;
    }
    if (u === margin || u === width - margin - 1 || (z % 8 === 0 && u % 4 === 0)) return glint;
    return lit;
  };
}

function ledge(pb: PixelBuffer, m: MassView, z: number, height: number, color: Color) {
  pb.box(m.x, m.y, z, m.w, m.d, height, color, shade(color, L.left), shade(color, L.right));
}

function belfry(pb: PixelBuffer, m: MassView, z: number, open: boolean, roof: Color) {
  const { x, y, w, d } = m;
  const small = Math.min(w, d) <= 9;
  const w2 = small ? w - 2 : Math.min(w - 2, Math.round(w * 0.7));
  const d2 = small ? d - 2 : Math.min(d - 2, Math.round(d * 0.7));
  const bx = x + Math.floor((w - w2) / 2);
  const by = y + Math.floor((d - d2) / 2);
  const height = Math.max(8, Math.min(w2, d2) + 1) + (open ? small ? 2 : 4 : 0);
  const sway = Math.sin(motion(m) * 5) * 0.48;
  const amber = m.active ? C.sand : shade(brass, 0.75);
  const recess = open ? 1 : 0;
  const bell = (width: number, direction: number) => (u: number, v: number) => {
    const dx = u - (width - 1) / 2;
    const bellX = dx - (height - 4 - v) * sway * direction;
    const bellWidth = small ? (v === 2 ? 4 : 3 - v * 0.28) : (v === 2 ? width * 0.29 : width * 0.23 - v * 0.19);
    if (v >= 2 && v <= height - 3 && Math.abs(bellX) < bellWidth) return bellX < 0 ? amber : brass;
    if (v === 1 && Math.abs(bellX) < 1) return brass;
    return m.active ? hex('#654831') : C.ink;
  };
  pb.box(bx + recess, by + recess, z, w2 - 2 * recess, d2 - 2 * recess, height, roof,
    bell((w2 - 2 * recess) * 2, 1), bell((d2 - 2 * recess) * 2, -1));
  const frame = (width: number, light: number) => (u: number, v: number) => {
    const dx = Math.abs(u - (width - 1) / 2);
    if (v === 0 || v === height - 1 || dx > width / 2 - 2 || (v === height - 2 && dx > width / 2 - 4)) {
      return shade(m.wall, light);
    }
    return SKIP;
  };
  pb.box(bx, by, z, w2, d2, height, roof, frame(w2 * 2, L.left), frame(d2 * 2, L.right));
  return { x: bx, y: by, w: w2, d: d2, z: z + height };
}

export const clocktower: Archetype = {
  id: 'clocktower',
  scaffoldAtBase: true,
  label: 'Clock tower',
  palettes,
  cap: [8, 1],
  clearance: () => 87,

  inset(m, floor) {
    if (m.slot !== 0 || floor === 0 || Math.min(m.w, m.d) <= 9) return 0;
    return Math.min(Math.round(Math.min(m.w, m.d) / 5), Math.floor((Math.min(m.w, m.d) - 10) / 2));
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const width = (face === 0 ? m.w : m.d) * 2;
    const wall = shade(m.wall, light);
    const edge = shade(m.wall, light + 0.16);
    if (m.slot === 0) {
      if (floor === 0 && Math.min(m.w, m.d) > 9) {
        const mortar = shade(m.wall, light * 0.85);
        return (u, v) => {
          if (v >= FH - 2) return v === FH - 1 ? edge : mortar;
          if (Math.abs(u - (width - 1) / 2) <= (v < 5 ? 2 : 1)) return C.ink;
          return v % 3 === 0 || (u + (v > 3 ? 3 : 0)) % 7 === 0 ? mortar : wall;
        };
      }
      return shaft(m, floor, face, width, wall, edge);
    }
    return (u, v) => {
      const offset = Math.abs(u - (width - 1) / 2);
      if (v === FH - 1 || v === 0) return edge;
      if (m.slot === 2) {
        const bay = Math.abs((u + 1) % 6 - 3);
        return u > 0 && u < width - 1 && v < 6 - bay && bay < 2.5 ? shade(glass, light) : wall;
      }
      if (m.slot === 1 && offset < width / 2 - 2 && v >= 2 && v <= 6) {
        return u % 4 === 1 || v === 2 ? edge : m.active && v < 5 ? shade(C.sand, light) : shade(C.teal, light);
      }
      if (m.slot >= 3 && offset < 2.8 && v < 6) return offset < 1.5 ? shade(C.soilDark, light) : edge;
      return wall;
    };
  },

  roof(pb, m, z) {
    const { x, y, w, d } = m;
    const roof = m.traits.chance(K.roofColor, 0.6) ? copper : C.slate;
    if (m.slot !== 0) {
      ledge(pb, m, z, 1, roof);
      if (m.slot === 1) {
        pb.box(x + 1, y + 1, z + 1, w - 2, d - 2, 3, C.mist, copper, glass);
        pb.box(x + 1, y + 1, z + 4, w - 2, d - 2, 1, roof, roof, shade(roof, L.right));
      } else if (m.slot === 2) {
        const cx = x + Math.floor(w / 2);
        const cy = y + Math.floor(d / 2);
        const radius = Math.min(w, d) / 2 - 0.5;
        disc(pb, cx, cy, z + 2, radius, brass);
        disc(pb, cx, cy, z + 3, radius - 0.4, C.sand);
        for (let i = 0; i < 8; i++) {
          for (let h = 0; h < 4 - i / 2; h++) pb.point(cx + i / 4, cy, z + 4 + h, C.soilDark);
        }
      } else {
        pyramid(pb, x, y, z + 1, w, d, roof);
        const cx = x + Math.floor((w - 3) / 2);
        pb.box(cx, y + d - 2, z + 1, 3, 2, 4, C.soil, C.ink, C.soilDark);
        const pop = motion(m) % 2.6;
        if (pop > 0.8 && pop < 1.9) {
          const step = Math.sin((pop - 0.8) / 1.1 * Math.PI);
          const cy = y + d + step;
          for (let i = 0; i < 4; i++) pb.point(cx + 0.5 + i / 4, cy, z + 3, C.sand);
          pb.point(cx + 1.25, cy + 0.25, z + 4, C.white);
          pb.point(cx + 1.25, cy + 0.75, z + 4, C.orange);
        }
      }
      return;
    }

    const stone = shade(m.wall, 1.24);
    ledge(pb, m, z, 2, stone);
    const small = Math.min(w, d) <= 9;
    const height = small ? 19 : Math.round((Math.min(w, d) * 2 - 3) * 1.45);
    pb.box(x, y, z + 2, w, d, height, stone, clock(m, 0, w * 2, height), clock(m, 1, d * 2, height));
    const crown = z + height + 4;
    ledge(pb, m, crown - 2, 2, stone);
    if (!small) {
      for (const px of [x, x + w - 1]) {
        for (const py of [y, y + d - 1]) {
          pb.box(px, py, crown, 1, 1, 3, stone, shade(m.wall, L.left), shade(m.wall, L.right));
          pb.point(px + 0.5, py + 0.5, crown + 3, brass);
        }
      }
    }
    const top = tops[m.traits.pick(K.roof, tops.length)];
    const cap = belfry(pb, m, crown, top === 'open', roof);
    if (top === 'dome') {
      const radius = Math.min(cap.w, cap.d) / 2;
      turned(pb, cap.x + cap.w / 2, cap.y + cap.d / 2, (k) => ({
        r: radius * Math.cos(k * Math.PI / 2),
        z: cap.z + (small ? 7 : Math.round(radius * 2.6)) * Math.sin(k * Math.PI / 2),
      }), 30, () => roof);
    } else if (top === 'stepped') {
      for (let i = 0; i < 3; i++) {
        pb.box(cap.x + i, cap.y + i, cap.z + 2 * i, cap.w - 2 * i, cap.d - 2 * i, 2,
          roof, shade(roof, L.left), shade(roof, L.right));
      }
    } else if (top === 'spire') {
      const rise = pyramid(pb, cap.x, cap.y, cap.z, cap.w, cap.d, roof, small ? 3 : 4);
      pb.box(cap.x + Math.floor(cap.w / 2), cap.y + Math.floor(cap.d / 2), cap.z + rise, 1, 1, 2, C.sand, brass, C.soil);
    } else {
      if (small) {
        pb.box(cap.x, cap.y, cap.z, cap.w, cap.d, 2, roof, shade(roof, L.left), shade(roof, L.right));
        pyramid(pb, cap.x + 1, cap.y + 1, cap.z + 2, cap.w - 2, cap.d - 2, roof, 1);
      } else {
        pb.box(cap.x - 1, cap.y - 1, cap.z, cap.w + 2, cap.d + 2, 2, roof, shade(roof, L.left), shade(roof, L.right));
      }
    }
  },

  ground(pb, s, pads) {
    const cx = s.bounds.x1 - 9;
    const cy = s.bounds.y1 - 9;
    const course = s.traits.chance(K.trim, 0.5) ? 4 : 5;
    const grout = hex('#9f9483');
    const paving = hex('#c1b5a2');
    drawGround(pb, s.bounds, pads, {
      border: () => shade(paving, 0.84),
      yard(x, y) {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy);
        const tick = Math.atan2(dy, dx) * 6 / Math.PI;
        if (Math.abs(r - 6.5) < 0.53 || (r > 4.3 && r < 8.6 && Math.abs(tick - Math.round(tick)) < 0.12)) return shade(C.soil, 0.83);
        if (r < 1.2 || (dx === 0 && dy > -5 && dy < 0)) return C.soil;
        return x % course === 0 || y % course === 0 ? grout : paving;
      },
    });
  },

  props(pb, s) {
    drawCrates(pb, s.pile.x, s.pile.y);
    drawSurroundings(pb, s, 0.28, s.traits.chance(K.extras, 0.5) ? drawTree : drawPine);
  },
};
