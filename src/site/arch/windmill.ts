import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { masonry, pyramid } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.windmill.palette)({
  whitewash: coats('#f1ede2', '#e6e1d4', '#f6f3ea', '#dbd6c8', '#ece7db'),
  'red brick': coats('#b0604a', '#a05540', '#be705a', '#924b38', '#a85a45'),
  'dark timber': coats('#6b5040', '#5f4738', '#785b49', '#533d30', '#654b3b'),
  'green timber': coats('#5c8a6a', '#50795d', '#6b9a79', '#456b51', '#568263'),
  'field stone': coats('#a8a598', '#9a978a', '#b6b3a7', '#8b887c', '#a19e91'),
  'sky blue': coats('#9cc4dc', '#8db7d1', '#add0e4', '#7da9c5', '#95bed7'),
  yellow: coats('#e8c765', '#dcb954', '#f0d47d', '#cfab45', '#e3c05d'),
  rust: coats('#b5653a', '#a65a32', '#c4764b', '#964f2a', '#ad5f36'),
});
/** Which palettes are laid in stone or brick, and which are boarded. */
const LAID = [false, true, false, false, true, false, false, false];
const BOARDED = [false, false, true, true, false, true, true, true];
const SAILS = inOrder(CATALOG.windmill.sails)<[Color, Color]>({
  white: [C.white, C.white],
  red: [hex('#c8434b'), hex('#c8434b')],
  blue: [hex('#4a7fc8'), hex('#4a7fc8')],
  cream: [hex('#f0dcae'), hex('#f0dcae')],
  green: [hex('#4f9a68'), hex('#4f9a68')],
  striped: [C.white, hex('#c8434b')],
});
const CAPS = inOrder(CATALOG.windmill.roof)({
  brown: hex('#6a4230'),
  black: hex('#343746'),
  red: hex('#a23e48'),
  green: hex('#2f7d5a'),
  copper: hex('#5fa58f'),
});
const DOORS = coats('#2f7d5a', '#b13e53', '#2f62b5', '#8a5a2b');
/** What grows in the fields: two flowers and the leaf between the rows. */
const CROPS: [Color, Color][] = [
  [hex('#e0485a'), hex('#f2c53d')],
  [hex('#b06ac8'), hex('#f2a6c2')],
  [hex('#e3c65a'), hex('#d4b04a')],
  [hex('#f08a3c'), hex('#f4f4f4')],
];
/** Width of the tower at its foot, in units, whatever the size of the plot. */
const FOOT = 11;

/**
 * Four sails turning in front of the tower. They lie in the plane of the left
 * face: r counts out along an arm, s across the cloth, both in pixels.
 */
function sails(pb: PixelBuffer, m: MassView, x: number, y: number, hub: number, reach: number): void {
  const [a, b] = SAILS[m.traits.pick(K.accent, SAILS.length)];
  const spin = m.time * (m.active ? 1.5 : 0.35);
  const cloth = Math.max(2, Math.round(reach / 5));
  for (let arm = 0; arm < 4; arm++) {
    const angle = spin + (arm * Math.PI) / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Half-pixel steps leave no holes at any angle.
    for (let r = 0; r <= reach; r += 0.5) {
      for (let s = 0; s <= cloth; s += 0.5) {
        const spar = s < 1;
        if (!spar && r < reach * 0.25) continue;
        const rib = Math.floor(r) % 4 === 0;
        const color = spar ? C.soilDark : rib ? shade(a, 0.78) : Math.floor(r / 4) % 2 === 0 ? a : b;
        // A unit along x is about 2.2 pixels long on the screen.
        pb.point(x + (r * cos - s * sin) / 2.2, y + (spar ? 0.25 : 0), hub + r * sin + s * cos, color);
      }
    }
  }
  pb.box(x - 0.5, y, hub - 1, 1, 1, 3, C.slate, C.dusk, C.ink);
}

/** A windmill in a field of flowers. The sails turn faster while work is going on. */
export const windmill: Archetype = {
  id: 'windmill',
  scaffoldAtBase: true,
  label: 'Windmill',
  palettes: PALETTES,
  cap: [7, 1],
  clearance: () => 46,

  // A tapering tower of much the same girth on a plot of any size.
  inset(m, floor) {
    if (m.slot !== 0) return 0;
    const base = Math.max(0, Math.floor((m.w - FOOT) / 2));
    const floors = Math.max(1, Math.round(m.target));
    const taper = Math.min(2, Math.floor((m.w - 2 * base - 7) / 2));
    return base + Math.floor((floor * (taper + 1)) / floors);
  },

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const mid = face === 0 ? m.w : m.d;
    const family = t.pick(K.palette, PALETTES.length);
    const coat = shade(m.wall, light);
    const seam = shade(m.wall, light * 0.84);
    const laid = masonry(m.seed, coat, shade(m.wall, light * 0.92), shade(m.wall, light * 0.74), 2, 4);
    const wood = shade(DOORS[t.pick(K.trim, DOORS.length)], light);
    const frame = shade(C.white, light);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const wing = m.slot !== 0;
    const door = floor !== 0 || face !== 0 ? -99 : wing ? m.door : mid;

    return (u, v) => {
      if (door >= 0 && u >= door - 2 && u < door + 2 && v <= 5) return v === 5 ? frame : wood;
      if (floor === 0 && v === 0) return shade(C.slate, light);
      const k = wing ? u % 8 : u - mid + 4;
      const window = wing || (floor > 0 && (floor + face) % 2 === 0);
      if (window && k >= 2 && k <= 5 && v >= 2 && v <= 5) {
        if (k === 2 || k === 5 || v === 2) return frame;
        return hash3(m.seed, floor * 64 + ((u / 8) | 0), face) < (m.active ? 0.75 : 0.3) ? lit : C.navy;
      }
      if (LAID[family]) return laid(u, v);
      return BOARDED[family] && v % 3 === 0 ? seam : coat;
    };
  },

  roof(pb, m, z) {
    const t = m.traits;
    const cap = CAPS[t.pick(K.roofColor, CAPS.length)];
    if (m.slot !== 0) {
      // A barn roof.
      pyramid(pb, m.x, m.y, z, m.w, m.d, cap, 2);
      return;
    }
    const { x, y, w, d } = m;
    pb.box(x - 1, y - 1, z, w + 2, d + 2, 1, shade(C.soil, 1.1), shade(C.soil, L.left), shade(C.soilDark, 1));
    pb.box(x, y, z + 1, w, d, 4, cap, shade(cap, L.left), shade(cap, L.right));
    pyramid(pb, x, y, z + 5, w, d, cap, 2);
    const hub = z + 3;
    sails(pb, m, x + w / 2, y + d + 1.5, hub, Math.min(30, hub - 3));
  },

  ground(pb, s, pads) {
    const [a, b] = CROPS[s.traits.pick(K.hut, CROPS.length)];
    const rows = s.traits.chance(K.cornice, 0.5);
    const near = s.built;
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        yard: (x, y, h) => {
          // A strip of grass around the buildings, flowers in rows beyond it.
          const close = x >= near.x0 - 2 && x < near.x1 + 2 && y >= near.y0 - 2 && y < near.y1 + 2;
          const line = rows ? x : y;
          if (close || line % 3 === 0) return h < 0.1 ? C.lime : C.leaf;
          return h < 0.2 ? C.green : Math.floor(line / 6) % 2 === 0 ? a : b;
        },
      },
      s.path,
    );
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.35, drawTree);
    drawCrates(pb, s.pile.x, s.pile.y);
  },
};
