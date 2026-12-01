import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawBricks, drawLamp, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { pyramid } from '../shapes';
import { K } from '../traits';

const stones = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.library.palette)({
  marble: stones('#e9e6df', '#dcd8cf', '#f1efea', '#cfcbc1', '#e2dfd7'),
  limestone: stones('#d8d2bf', '#cbc4ae', '#e3decd', '#beb69f', '#d1cab6'),
  sandstone: stones('#dcc393', '#cfb37f', '#e7d2a8', '#c2a46e', '#d5ba88'),
  granite: stones('#9a9fa8', '#8b9099', '#abb0b8', '#7d828b', '#a2a7af'),
  'red brick': stones('#b0604a', '#a05540', '#be705a', '#924b38', '#a85a45'),
  'rose marble': stones('#e3c4c0', '#d6b3af', '#ecd3d0', '#c9a39f', '#dcbbb7'),
  'green stone': stones('#9fb5a3', '#8fa694', '#b0c4b3', '#809785', '#a7bcab'),
  'black and gold': stones('#3f4250', '#353846', '#4a4d5c', '#2c2f3b', '#444756'),
});
/** The color of the columns, where it is not simply a lighter wall. In the order of the palettes. */
const COLUMNS: (Color | null)[] = [null, null, null, null, hex('#ece6d8'), null, null, hex('#d8a13c')];
const ROOFS = inOrder(CATALOG.library.roof)({
  copper: hex('#5fa58f'),
  terracotta: hex('#c0603f'),
  slate: hex('#566c86'),
  lead: hex('#8e97a3'),
  gold: hex('#d8a13c'),
});
/** Doors: bronze, oak, green and oxblood. */
const DOORS = [hex('#8a5a2b'), hex('#6a4230'), hex('#2f5d4a'), hex('#7a2f3a')];
const GLASS = [C.navy, C.teal, C.dusk, hex('#3b2f4a')];
/** Width of one bay of the colonnade, in pixels. */
const BAY = 6;

const columnColor = (m: MassView): Color =>
  COLUMNS[m.traits.pick(K.palette, PALETTES.length)] ?? shade(m.wall, 1.12);

/** A railing on turned posts: a rail on top, every other post cut away below it. */
const balustrade = (base: Color) => (u: number, v: number): number =>
  v === 2 || v === 0 || (u & 1) === 0 ? base : SKIP;

/** A flat roof behind a balustrade. */
function terrace(pb: PixelBuffer, m: MassView, z: number): void {
  const x1 = m.x + m.w;
  const y1 = m.y + m.d;
  const stone = columnColor(m);
  pb.top(m.x, x1, m.y, y1, z, (x, y) =>
    x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1 ? stone : shade(m.wall, 0.8),
  );
  pb.left(m.x, x1, y1, z, z + 3, balustrade(shade(stone, L.left)));
  pb.right(x1, m.y, y1, z, z + 3, balustrade(shade(stone, L.right)));
}

/** A library: a colonnade around tall windows, under a pediment, a dome or a roof terrace. */
export const library: Archetype = {
  id: 'library',
  label: 'Library',
  palettes: PALETTES,
  cap: [3, 2],
  clearance: () => 38,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const width = 2 * (face === 0 ? m.w : m.d);
    // The colonnade is centered: the same margin at both ends of the wall.
    const margin = ((width - 2) % BAY) >> 1;
    const column = shade(columnColor(m), light);
    const shadow = shade(columnColor(m), light * 0.86);
    const recess = shade(m.wall, light * 0.8);
    const course = shade(m.wall, light * 0.94);
    const plinth = shade(m.wall, light * 0.7);
    const glass = shade(GLASS[m.traits.pick(K.glass, GLASS.length)], face === 0 ? 1 : 0.85);
    // The band over the columns: plain stone, gilded, or dark.
    const frieze = [column, shade(C.sand, light), shade(m.wall, light * 0.6)][m.traits.pick(K.trim, 3)];
    const lit = shade(C.sand, face === 0 ? 1 : 0.88);
    const bronze = shade(DOORS[m.traits.pick(K.accent, DOORS.length)], light + 0.1);
    const top = floor === Math.max(1, Math.round(m.target)) - 1;
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    const litShare = m.active ? 0.8 : 0.3;

    return (u, v) => {
      const dx = u - door;
      if (dx >= -3 && dx < 3 && v <= 6) {
        // Bronze double doors in a stone frame.
        if (v === 6 || dx === -3 || dx === 2) return column;
        if (v === 3 && (dx === -1 || dx === 0)) return shade(C.sand, light);
        return dx === -1 ? shade(bronze, 0.85) : bronze;
      }
      // The entablature runs over the columns, the plinth under them.
      if (top && v === FH - 1) return frieze;
      if (floor === 0 && v === 0) return plinth;

      const k = (((u - margin) % BAY) + BAY) % BAY;
      if (k < 2) return k === 0 ? column : shadow;
      // Capitals and bases stand a pixel proud of the shaft.
      if ((k === 2 || k === BAY - 1) && ((top && v === FH - 2) || (floor === 0 && v === 1))) return column;
      if (floor > 0 && v === 0) return course;
      if ((k === 3 || k === 4) && v >= 2 && v <= (top ? 5 : 6)) {
        const id = floor * 64 + ((u / BAY) | 0);
        return hash3(m.seed, id, face) < litShare ? lit : glass;
      }
      return recess;
    };
  },

  roof(pb, m, z) {
    const t = m.traits;
    const roof = ROOFS[t.pick(K.roofColor, ROOFS.length)];
    const stone = columnColor(m);

    if (m.slot !== 0) {
      // A wing: a low hipped roof, or a terrace.
      if (t.unit(K.wingRoof, m.slot) < 0.6) {
        pb.box(m.x, m.y, z, m.w, m.d, 1, stone, shade(stone, L.left), shade(stone, L.right));
        pyramid(pb, m.x, m.y, z + 1, m.w, m.d, roof, 1);
      } else {
        terrace(pb, m, z);
      }
      return;
    }

    const kind = t.pick(K.roof, 3);
    if (kind === 0) {
      // A pediment over the front: the roof's ridge runs back from it.
      pb.box(m.x, m.y, z, m.w, m.d, 1, stone, shade(stone, L.left), shade(stone, L.right));
      const rake = shade(stone, L.left);
      const field = shade(m.wall, L.left * 0.86);
      // A low pitch: each course of the roof steps in by two units.
      for (let k = 0; 4 * k < m.w; k++) {
        const w = m.w - 4 * k;
        pb.box(m.x + 2 * k, m.y, z + 1 + k, w, m.d, 1, roof, (u) => (u < 2 || u >= 2 * w - 2 ? rake : field), shade(roof, L.right));
      }
      return;
    }

    terrace(pb, m, z);
    const cx = m.x + (m.w >> 1);
    const cy = m.y + (m.d >> 1);
    if (kind === 1) {
      // A dome on a drum, with a lantern on top.
      const r = Math.max(2, Math.min(5, (m.w - 4) >> 1));
      const drum = (light: number) => (u: number, v: number): Color =>
        v === 1 && u % 4 === 1 ? C.navy : shade(m.wall, light);
      pb.box(cx - r, cy - r, z, 2 * r, 2 * r, 3, stone, drum(L.left), drum(L.right));
      let top = z + 3;
      for (let k = 0; k < r; k++, top += 2) {
        const half = Math.max(1, Math.round(Math.sqrt(r * r - k * k)));
        pb.box(cx - half, cy - half, top, 2 * half, 2 * half, 2, shade(roof, 1.08), shade(roof, L.left), shade(roof, L.right));
      }
      pb.box(cx - 1, cy - 1, top, 2, 2, 2, C.sand, shade(stone, L.left), shade(stone, L.right));
      pb.point(cx - 0.5, cy - 0.5, top + 2, C.sand);
      pb.point(cx - 0.5, cy - 0.5, top + 3, C.sand);
    } else {
      // A glass pyramid lighting the reading room below.
      const half = Math.max(2, Math.min(4, (m.w - 4) >> 1));
      const glow = m.active ? C.sand : C.cyan;
      pyramid(pb, cx - half, cy - half, z, 2 * half, 2 * half, glow, 2);
    }
  },

  ground(pb, s, pads) {
    const grounds = s.traits.pick(K.hut, 3);
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        yard: (x, y, h) => {
          // A plain lawn, a lawn mown in squares, or a gravel court.
          if (grounds === 1) return (((x >> 1) + (y >> 1)) & 1) === 0 ? C.leaf : shade(C.leaf, 0.9);
          if (grounds === 2) return h < 0.15 ? C.dirtDark : h > 0.9 ? C.concrete : C.dirt;
          return h < 0.06 ? C.lime : h > 0.93 ? C.green : C.leaf;
        },
        // Stone paving up to the door.
        walk: (x, y) => ((x + y) & 1) === 0 ? C.concrete : shade(C.concrete, 0.9),
      },
      s.path,
    );
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.75, drawTree);
    drawBricks(pb, s.pile.x, s.pile.y);
    if (s.path !== null) {
      // Steps up to the door, and a lamp on either side of the walk.
      const stone = C.white;
      pb.box(s.path.x0 - 1, s.path.y0 + 1, 0, 4, 1, 2, stone, shade(stone, L.left), shade(stone, L.right));
      pb.box(s.path.x0 - 1, s.path.y0 + 2, 0, 4, 1, 1, stone, shade(stone, L.left), shade(stone, L.right));
      drawLamp(pb, s.path.x0 - 2, s.path.y0 + 5, s.active);
      drawLamp(pb, s.path.x1 + 1, s.path.y0 + 5, s.active);
    }
  },
};
