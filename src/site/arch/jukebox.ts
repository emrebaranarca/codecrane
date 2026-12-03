import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround } from '../draw-ground';
import { drawCrates, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { disc, turned } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);
const PALETTES = inOrder(CATALOG.jukebox.palette)({
  cherry: coats('#b84253', '#92344a', '#d76161', '#ab3a52', '#81354c'),
  seafoam: coats('#4f9e8d', '#387c75', '#72b6a1', '#338e89', '#356866'),
  butterscotch: coats('#ca8943', '#a36136', '#e4aa59', '#ba7740', '#905533'),
  bubblegum: coats('#ca6a92', '#a75780', '#e58dab', '#bc659b', '#985377'),
  cobalt: coats('#4272ae', '#365589', '#6899cc', '#4866a2', '#354777'),
  plum: coats('#8b538f', '#704573', '#ae76a8', '#854b82', '#634466'),
  ivory: coats('#dcc9a5', '#a39079', '#eee0c3', '#c2ad87', '#9d8b75'),
  walnut: coats('#925a46', '#714135', '#b18160', '#884d42', '#643d38'),
});
const TUBES = inOrder(CATALOG.jukebox.tubes)({
  strawberry: coats('#f75188', '#ff9c91', '#ffe0c7'),
  'ice blue': coats('#459fdf', '#62e5ed', '#d0fff5'),
  amber: coats('#f08647', '#ffc350', '#fff1a0'),
  mint: coats('#37ae86', '#8aeb91', '#ecffc3'),
  ultraviolet: coats('#9560e9', '#db90f4', '#ffe4ff'),
});
const LABELS = inOrder(CATALOG.jukebox.record)({
  tomato: hex('#f66b59'),
  lemon: hex('#f5d355'),
  turquoise: hex('#4eddbf'),
  lavender: hex('#ba9af5'),
  cream: hex('#fff0cf'),
});
const CHROME = hex('#aebacb');
const GLASS = hex('#385670');
const VINYL = hex('#202335');

function tubeWidth(w: number): number {
  return w >= 12 ? 6 : 2;
}

function tube(m: MassView, colors: Color[], at: number, across: number, width: number): Color {
  const wide = width === 6;
  const band = across >= width / 2 ? 1 : 0;
  const core = !wide || Math.floor(across) % 3 === 1;
  const color = colors[band];
  if (!m.active) return shade(color, core ? 0.82 : 0.58);
  const pulse = ((at - m.time * 12 + band * 5) % 18 + 18) % 18 < 6;
  if (core && pulse && band === 1) return colors[2];
  return shade(color, core ? (pulse ? 1.68 : 1.38) : (pulse ? 1.05 : 0.79));
}

function cone(x: number, y: number, radius: number): Color | undefined {
  const r = Math.hypot(x, y);
  if (r > radius) return undefined;
  if (r > radius - 0.8) return CHROME;
  if (r > radius - 1.7) return C.ink;
  return r < radius * 0.32 ? C.mist : r < radius * 0.63 ? C.slate : C.dusk;
}

function crown(pb: PixelBuffer, m: MassView, z: number): void {
  const { x, y, w, d } = m;
  const front = y + d;
  const radius = w;
  const tubes = tubeWidth(w);
  const frame = tubes + 2;
  const spring = w < 8 ? 8 : 10;
  const rise = Math.min(25, Math.round(w * (m.traits.chance(K.roof, 0.5) ? 1.07 : 1.23)));
  const colors = TUBES[m.traits.pick(K.accent, TUBES.length)];
  const label = LABELS[m.traits.pick(K.glass, LABELS.length)];
  const lacquer = shade(m.wall, L.left);
  const rings = m.traits.chance(K.window, 0.5);
  const hub = Math.floor(rise * 0.34) + 7;
  const recordRadius = Math.min(radius - frame, Math.floor(rise * 0.49) + 2);
  const spin = m.active ? m.time * 4 : 0;
  const top = (dx: number) => spring + Math.floor(rise * Math.sqrt(Math.max(0, 1 - (dx / radius) ** 2)));

  pb.top(x, x + w, y, front, z, m.wall);
  const split = y + Math.floor(d / 2);
  const setback = w >= 12 ? 2 : 1;
  const drawShell = (y0: number, y1: number, inset: number, drop: number) => {
    const first = inset * 2;
    const end = (w - inset) * 2;
    const rib = (depth: number) => depth < 0.75 || depth % 4 < 0.5 || y1 - y0 - depth <= 0.75;
    pb.right(x + w - inset, y0, y1, z, z + spring - drop, (u, v) =>
      rib((y1 - y0) - (u + 0.5) / 2) || v === spring - drop - 1 ? shade(CHROME, L.right) : shade(m.wall, L.right));
    for (let col = first; col < end; col++) {
      const dx = col + 0.5 - radius;
      const height = top(dx) - drop;
      const nextHeight = col === end - 1 ? spring - drop : top(dx + 1) - drop;
      for (let depth = 0; depth < y1 - y0; depth += 0.25) {
        const roof = rib(depth) ? CHROME : shade(m.wall, dx < 0 ? 1.14 : 0.92);
        for (let side = 0; side < 0.5; side += 0.25) {
          for (let h = Math.min(height, nextHeight); h <= height; h++) {
            pb.point(x + col / 2 + side, y0 + depth, z + h - 1, h === height ? roof : shade(roof, 0.82));
          }
        }
      }
    }
  };
  drawShell(y, split, setback, w >= 12 ? 5 : 3);
  drawShell(split, front, 0, 0);

  pb.left(x, x + w, front, z, z + spring + rise, (u, v) => {
    const dx = u + 0.5 - radius;
    if (v >= top(dx)) return SKIP;
    const edge = radius - Math.hypot(dx, Math.max(0, v - spring + 1) * radius / rise);
    if (edge < 1) return CHROME;
    if (edge < 1 + tubes) {
      const arc = Math.atan2(Math.max(0, v - spring + 1), -dx);
      return tube(m, colors, z + Math.min(v, spring) + arc * radius - (dx > 0 ? Math.max(0, spring - v) * 2 : 0), edge - 1, tubes);
    }
    if (edge < frame) return CHROME;
    if (v < 2) return v === 0 ? C.ink : CHROME;
    if (v < 6 && Math.abs(dx) < radius - frame) {
      const bar = Math.floor(u / 2);
      const level = m.active ? 1 + Math.floor(3 * (0.5 + 0.5 * Math.sin(m.time * 7 + bar * 1.9))) : 1;
      return u % 2 === 0 && v - 2 < level ? shade(colors[1], m.active ? 1 : 0.55) : C.ink;
    }
    if (v < 6) return lacquer;

    const rx = dx + 1;
    const ry = (v - hub) * 0.94;
    const r = Math.hypot(rx, ry);
    const pivot = Math.min(radius - frame, recordRadius + 1);
    const arm = pivot - Math.max(0, hub + 4 - v) * 0.46;
    if (dx > 0 && v >= hub - 3 && v <= hub + 5 && Math.abs(dx - arm) < 0.8) return C.white;
    if (dx > 0 && v === hub - 3 && Math.abs(dx - arm + 1) < 1.3) return C.mist;
    if (r < recordRadius) {
      if (r < 0.85) return C.white;
      if (r < Math.max(2, recordRadius * 0.4)) return label;
      const angle = Math.atan2(ry, rx) - spin;
      if (Math.cos(angle) > 0.88) return C.slate;
      return rings && Math.floor(r) % 2 === 0 ? C.dusk : VINYL;
    }
    return v === 6 || (rings && u === 5) ? shade(GLASS, 1.25) : GLASS;
  });
}

export const jukebox: Archetype = {
  id: 'jukebox',
  scaffoldAtBase: true,
  label: 'Giant jukebox',
  palettes: PALETTES,
  cap: [4, 2],
  clearance: () => 49,

  facade(m, floor, face) {
    const width = 2 * (face === 0 ? m.w : m.d);
    const tubes = tubeWidth(m.w);
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const metal = shade(CHROME, light + 0.08);
    const colors = TUBES[m.traits.pick(K.accent, TUBES.length)];
    const label = LABELS[m.traits.pick(K.glass, LABELS.length)];
    return (u, v) => {
      const edge = Math.min(u, width - 1 - u);
      const z = floor * FH + v;
      if (m.slot === 2) {
        return edge === 0 || v === 0 ? metal : wall;
      }
      if (m.slot !== 0) {
        const speaker = cone(u % 10 - 4.5, v - 3.5, 3.85);
        return speaker ?? (edge === 0 || v === 0 ? metal : wall);
      }
      if (face === 1) {
        if (edge < 2 || v === 0) return edge === 0 ? C.white : metal;
        if (edge < 4) return wall;
        if (u < width * 0.58) return v === 2 || v === 4 || v === 6 ? C.ink : wall;
        return cone(u - Math.floor(width * 0.76), v - 4, 3.5) ?? wall;
      }
      if (edge === 0) return metal;
      if (edge <= tubes) return tube(m, colors, z + (u < width / 2 ? 0 : width), edge - 1, tubes);
      if (edge === tubes + 1 || z === 0) return C.white;
      if (floor === 0) {
        if (v === 6) return C.ink;
        if (v === 7) return u % 3 === 0 ? C.dusk : C.white;
        return u % 4 === 0 ? C.white : u % 4 === 1 ? metal : v % 2 === 0 ? C.dusk : C.ink;
      }
      if (v === 0 || v === 5) return metal;
      if (v >= 6) return v === 7 && u % 4 < 2 ? C.white : wall;
      const record = Math.hypot((u % 7 - 3) * 0.72, v - 2.5);
      return record < 0.95 ? label : record < 2.05 ? C.ink : GLASS;
    };
  },

  shape(pb, m, _floor, z) {
    if (m.slot !== 3) return false;
    const r = Math.min(m.w, m.d) / 2;
    const x = m.x + m.w / 2;
    const y = m.y + m.d / 2;
    turned(pb, x, y, (k) => ({ r, z: z + k * (FH - 1) }), FH - 1, (angle, at) => {
      const v = at - z;
      return v === 0 || v === FH - 1 || Math.floor(angle * 24) % 4 === 0 ? CHROME : m.wall;
    }, m);
    disc(pb, x, y, z + FH, r, C.white);
    return true;
  },

  roof(pb, m, z) {
    if (m.slot === 0) {
      crown(pb, m, z);
      return;
    }
    const { x, y, w, d } = m;
    if (m.slot === 3) {
      const r = Math.min(w, d) / 2;
      disc(pb, x + w / 2, y + d / 2, z + 1, r, CHROME);
      disc(pb, x + w / 2, y + d / 2, z + 2, r - 0.4, hex('#fff0cf'));
      return;
    }
    pb.box(x, y, z, w, d, 1, (cx, cy) =>
      cx === x + w - 1 || cy === y + d - 1 ? CHROME : shade(m.wall, 0.85), CHROME, shade(CHROME, L.right));
    if (m.slot === 2) {
      const lid = shade(m.wall, 0.72);
      const keys = (u: number, v: number) => {
        if (u % 3 === 2) return C.mist;
        return v >= 2 && [1, 2, 4, 5, 6].includes(Math.floor(u / 3) % 7) && u % 3 === 1
          ? C.ink : C.white;
      };
      // The lid narrows toward the tail, behind the keyboard.
      pb.box(x, y + 1, z + 1, w - 1, d - 2, 3, lid, m.wall, shade(lid, L.right));
      pb.box(x, y, z + 1, Math.max(1, w - 3), 1, 3, lid, m.wall, shade(lid, L.right));
      pb.box(x + w - 1, y, z + 1, 1, d, 1, C.white, C.white, C.white);
      pb.left(x, x + w, y + d, z - 1, z + 2, keys);
      pb.right(x + w, y, y + d, z - 1, z + 2, keys);
    }
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    const tile = s.traits.chance(K.hut, 0.5) ? hex('#b4a59a') : hex('#a4b9bf');
    const colors = TUBES[s.traits.pick(K.accent, TUBES.length)];
    const darkTile = shade(tile, 0.72);
    const tick = Math.floor(s.time * 3);
    const checks = (x: number, y: number) => {
      const tx = Math.floor((x - b.x0) / 3);
      const ty = Math.floor((y - b.y0) / 3);
      if (s.active && hash3(tx, ty, tick) < 0.075) {
        return shade(colors[Math.floor(hash3(tx, ty, 19) * colors.length)], 0.84);
      }
      return (tx + ty) % 2 === 0 ? tile : darkTile;
    };
    drawGround(pb, b, pads, {
      yard: checks,
      border: (x, y) => x === b.x0 + 1 || x === b.x1 - 2 || y === b.y0 + 1 || y === b.y1 - 2
        ? shade(colors[1], s.active ? 1 : 0.7) : C.dusk,
      side: (light) => (_u, v) => v === 4 ? shade(colors[0], light) : shade(C.dusk, light),
    });
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.16, drawTree);
    drawCrates(pb, s.pile.x, s.pile.y);
    const main = s.masses.find((m) => m.slot === 0);
    if (!main || main.built < 1 || Math.abs(main.built - main.target) > 1e-3 || !s.active) return;
    const colors = TUBES[s.traits.pick(K.accent, TUBES.length)];
    for (let i = 0; i < 3; i++) {
      const phase = (s.time * 0.65 + i / 3) % 1;
      const x = main.x + main.w * (0.18 + i * 0.28) + Math.sin(phase * 5);
      const y = main.y + main.d + 1;
      const z = Math.floor(main.built) * FH + 23 + Math.floor(phase * 17);
      const glyph = ['..##', '..#.', '..#.', '..#.', '###.', '##..'];
      for (let row = 0; row < glyph.length; row++) {
        for (let col = 0; col < glyph[row].length; col++) {
          if (glyph[row][col] !== '#') continue;
          pb.point(x + col / 2, y, z + col / 2 - row, colors[(i + 1) % colors.length]);
        }
      }
    }
  },
};
