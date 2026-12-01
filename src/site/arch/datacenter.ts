import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawHut, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { K } from '../traits';

const panels = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.datacenter.palette)({
  white: panels('#e8eaee', '#d9dce2', '#f1f2f5', '#cbcfd6', '#e0e3e8'),
  gray: panels('#a4a9b3', '#959aa5', '#b3b8c1', '#878c97', '#abb0ba'),
  black: panels('#3a3d49', '#31343f', '#454856', '#292c36', '#3f424f'),
  navy: panels('#34487a', '#2c3e6b', '#3e538a', '#25355c', '#394e82'),
  sand: panels('#d6c7a3', '#c9b991', '#e0d3b4', '#bcab80', '#cfbf9a'),
  green: panels('#5f8f78', '#538169', '#6c9c86', '#47735c', '#65957f'),
  orange: panels('#d9824a', '#cb743d', '#e39160', '#bd6631', '#de8a55'),
  'two tone': panels('#e6e8ec', '#454856', '#d3d6dc', '#34374a', '#eef0f3'),
});
const LIGHTS = inOrder(CATALOG.datacenter.lights)({
  green: hex('#5dfc8a'),
  blue: hex('#58b4ff'),
  amber: hex('#ffc04d'),
  magenta: hex('#ff6ad5'),
  cyan: C.cyan,
  white: C.white,
});
const YARDS = [hex('#4b5060'), hex('#565a63'), hex('#5f5a58')];
/** Width of one wall panel, in pixels. */
const PANEL = 8;

/** A cooling unit, 3 x 3 units: a casing with a fan in the middle that turns while work is going on. */
function cooler(pb: PixelBuffer, m: MassView, x: number, y: number, z: number): void {
  const turning = m.active && Math.floor(m.time * 8 + x + y) % 2 === 0;
  const fan = turning ? C.slate : C.ink;
  const side = (light: number) => (_u: number, v: number): Color => shade(v === 1 ? C.slate : C.mist, light);
  pb.box(x, y, z, 3, 3, 3, (cx, cy) => (cx === x + 1 && cy === y + 1 ? fan : C.white), side(L.left), side(L.right));
}

/** A row of solar panels, tilted toward the front. */
function solar(pb: PixelBuffer, x: number, y: number, z: number, w: number): void {
  const cell = (cx: number): Color => ((cx - x) % 3 === 2 ? C.mist : C.navy);
  pb.box(x, y, z, w, 1, 2, cell, shade(C.slate, L.left), shade(C.slate, L.right));
  pb.box(x, y + 1, z, w, 1, 1, cell, shade(C.navy, L.left), shade(C.slate, L.right));
}

/** A data center: windowless halls, rows of status lights, and cooling on the roof. */
export const datacenter: Archetype = {
  id: 'datacenter',
  label: 'Data center',
  palettes: PALETTES,
  cap: [4, 3],
  clearance: () => 40,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const panel = shade(m.wall, light);
    const seam = shade(m.wall, light * 0.82);
    const led = LIGHTS[m.traits.pick(K.accent, LIGHTS.length)];
    const on = shade(led, face === 0 ? 1 : 0.85);
    const off = shade(led, 0.28);
    const stripe = shade(led, light * 0.8);
    const steel = shade(C.mist, light);
    const top = floor === Math.max(1, Math.round(m.target)) - 1;
    // The cladding: flat panels, corrugated sheet, or panels with a raised fin.
    const cladding = m.traits.pick(K.window, 3);
    const rib = shade(m.wall, light * 0.93);
    const fin = shade(m.wall, light * 1.1);
    // The company's color in one line: under the roof, along the base, or nowhere.
    const band = m.traits.pick(K.trim, 3);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    // The lights flicker with traffic: fast while work is going on, slow otherwise.
    const tick = Math.floor(m.time * (m.active ? 6 : 0.7));
    const share = m.active ? 0.78 : 0.5;

    return (u, v) => {
      const dx = u - door;
      if (dx >= -3 && dx < 3 && v <= 5) {
        // A steel door, with a card reader beside it.
        if (dx === 2) return v === 3 ? on : panel;
        if (v === 5 || dx === -3 || dx === 1) return C.dusk;
        return steel;
      }
      if (band === 0 && top && v === FH - 2) return stripe;
      if (band === 1 && floor === 0 && v === FH - 1) return stripe;
      if (v === 0) return seam;
      const k = u % PANEL;
      if (k === 0) return seam;
      // A dark slot of status lights on every panel.
      if (v === 4 && k >= 2 && k <= 6) {
        if (k % 2 === 1) return C.ink;
        return hash3(m.seed + tick, floor * 64 + (u >> 1), face) < share ? on : off;
      }
      // Air intakes along the ground.
      if (floor === 0 && k >= 2 && k <= 6 && (v === 1 || v === 2)) return v === 1 ? C.dusk : shade(C.slate, light);
      if (cladding === 1) return v % 2 === 0 ? rib : panel;
      return cladding === 2 && k === 4 ? fin : panel;
    };
  },

  roof(pb, m, z) {
    const t = m.traits;
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    const deck = shade(m.wall, 0.72);
    pb.top(m.x, x1, m.y, y1, z, (x, y) =>
      x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1 ? m.wall : deck,
    );

    // A wing may carry solar panels instead of cooling.
    if (m.slot !== 0 && t.unit(K.wingRoof, m.slot) < 0.45) {
      for (let y = m.y + 1; y + 2 <= y1 - 1; y += 3) solar(pb, m.x + 1, y, z, m.w - 2);
      return;
    }

    // Cooling units in rows. On the main hall the back corner is kept for the mast.
    for (let x = m.x + 1; x + 3 <= x1 - 1; x += 5) {
      for (let y = m.y + 1; y + 3 <= y1 - 1; y += 4) {
        if (m.slot === 0 && x < m.x + 5 && y < m.y + 5) continue;
        cooler(pb, m, x, y, z);
      }
    }
    if (m.slot !== 0) return;

    const mx = m.x + 2;
    const my = m.y + 2;
    const kind = t.pick(K.roof, 3);
    if (kind === 2) {
      // A water tank for the cooling loop.
      pb.box(mx - 1, my - 1, z, 3, 3, 5, C.white, shade(C.white, L.left), shade(C.white, L.right));
      pb.box(mx - 1, my - 1, z + 5, 3, 3, 1, C.mist, shade(C.slate, L.left), shade(C.slate, L.right));
      return;
    }
    // A mast with a warning light. One kind carries a dish as well.
    const height = kind === 0 ? 12 : 18;
    for (let k = 0; k < height; k++) pb.point(mx, my, z + k, k % 4 === 3 ? C.red : C.white);
    pb.point(mx, my, z + height, m.blink ? C.red : C.dusk);
    if (kind === 0) {
      pb.box(mx, my + 1, z + 6, 1, 2, 3, C.white, C.white, shade(C.mist, 1));
    } else {
      pb.point(mx - 1, my, z + 12, C.white);
      pb.point(mx + 1, my, z + 12, C.white);
      pb.point(mx, my - 1, z + 8, C.white);
      pb.point(mx, my + 1, z + 8, C.white);
    }
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    const yard = YARDS[s.traits.pick(K.hut, YARDS.length)];
    drawGround(
      pb,
      b,
      pads,
      {
        border: grass,
        yard: (x, y, h) => {
          // Parking bays along the front.
          if (y >= b.y1 - 7 && y < b.y1 - 3 && x >= 6 && x % 3 === 0) return C.white;
          return h < 0.1 ? shade(yard, 0.9) : h > 0.97 ? C.slate : yard;
        },
        walk: () => C.concrete,
      },
      s.path,
    );
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.2, drawTree);
    drawHut(pb, s.hut.x, s.hut.y, [C.white, C.mist, C.sand][s.traits.pick(K.snow, 3)]);
    drawCrates(pb, s.pile.x, s.pile.y);
  },
};
