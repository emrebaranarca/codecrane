import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import type { Archetype, MassView, Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawBricks, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { flag, masonry, pyramid, water } from '../shapes';
import { K } from '../traits';

const stones = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.castle.palette)({
  'gray stone': stones('#a9adb5', '#bcc0c7', '#959aa3', '#c9ccd2', '#8a8f98'),
  sandstone: stones('#d9c08a', '#e3cea0', '#c9ad74', '#ecdcb4', '#b89a62'),
  basalt: stones('#5a5f6b', '#6c7180', '#4c505b', '#7d8291', '#42464f'),
  'white marble': stones('#eceae4', '#dedbd2', '#f4f2ee', '#cfccc2', '#e4e1d9'),
  'red sandstone': stones('#b9705a', '#c9836c', '#a55f4b', '#d6977f', '#93523f'),
  mossy: stones('#8f9a84', '#a3ad98', '#7c8772', '#b5bfab', '#6c7663'),
  ice: stones('#cfe3ee', '#b9d5e6', '#e2eff5', '#a6c7dc', '#d9eaf2'),
  obsidian: stones('#4a3f5c', '#5c5070', '#3d344d', '#6e6183', '#332b41'),
});
const ROOFS = inOrder(CATALOG.castle.roof)({
  blue: hex('#3f5f9a'),
  red: hex('#a23e48'),
  green: hex('#3f7d5a'),
  purple: hex('#6a4a8f'),
  gold: hex('#d8a13c'),
  charcoal: hex('#3f4250'),
});
const FLAGS = inOrder(CATALOG.castle.flag)({
  red: C.red,
  blue: C.blue,
  gold: C.sand,
  green: C.green,
  white: C.white,
  purple: hex('#8a5aa8'),
});

/** Stone for a wall of this building, in the light of one face: great blocks, or small ones. */
function stonework(m: MassView, light: number) {
  const fine = m.traits.chance(K.cornice, 0.4);
  return masonry(
    m.seed,
    shade(m.wall, light),
    shade(m.wall, light * 0.92),
    shade(m.wall, light * 0.7),
    fine ? 3 : 4,
    fine ? 4 : 6,
  );
}

/** A parapet with gaps: solid for its lower half, every other pair of columns cut away above. */
const battlement = (base: Color) => (u: number, v: number): number =>
  v < 2 || ((u >> 1) & 1) === 0 ? base : SKIP;

/** A round-looking turret: a slim stone shaft with a slit, under a pointed roof. Returns its top. */
function turret(pb: PixelBuffer, m: MassView, x: number, y: number, z: number, size: number, height: number, roof: Color): number {
  const slit = (light: number) => {
    const stone = stonework(m, light);
    const middle = size - 1;
    return (u: number, v: number): Color =>
      (u === middle || u === middle + 1) && v >= height - 6 && v <= height - 3 ? C.ink : stone(u, v);
  };
  pb.box(x, y, z, size, size, height, m.wall, slit(L.left), slit(L.right));
  return z + height + pyramid(pb, x, y, z + height, size, size, roof, 3);
}

/** A moat two cells wide, hugging the walls. */
function inMoat(b: Scene['built'], x: number, y: number): boolean {
  const dx = Math.max(b.x0 - x, x - (b.x1 - 1), 0);
  const dy = Math.max(b.y0 - y, y - (b.y1 - 1), 0);
  const out = Math.max(dx, dy);
  return out === 1 || out === 2;
}

/** A castle: stone walls with battlements, turrets under pointed roofs, flags, and a moat. */
export const castle: Archetype = {
  id: 'castle',
  label: 'Castle',
  palettes: PALETTES,
  // The keep stands over its outer wards.
  cap: [6, 3],
  clearance: () => 46,

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const stone = stonework(m, light);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const wood = shade(C.soilDark, light + 0.15);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    // The openings: plain slits, crosses for crossbows, or wider loops.
    const opening = m.traits.pick(K.window, 3);
    const open = (k: number, v: number): boolean => {
      if (opening === 2) return (k === 3 || k === 4) && v >= 3 && v <= 5;
      if (k === 3 && v >= 2 && v <= 5) return true;
      return opening === 1 && v === 4 && (k === 2 || k === 4);
    };
    // Ivy climbs the lower walls of some castles, thinning out as it goes.
    const ivy = m.traits.chance(K.trim, 0.4);
    const leaf = shade(C.green, light);
    const overgrown = (u: number, v: number): boolean => {
      const height = floor * 8 + v;
      return ivy && height < 14 && hash3(m.seed, (u >> 1) + face * 97, height >> 1) < 0.5 - height * 0.035;
    };

    return (u, v) => {
      if (floor === 0) {
        // The gate: an arched opening behind a portcullis.
        const dx = u - door;
        if (dx >= -4 && dx < 4 && v <= 6) {
          const corner = (v === 6 && (dx <= -3 || dx >= 2)) || (v === 5 && (dx === -4 || dx === 3));
          if (corner) return stone(u, v);
          return (dx & 1) === 0 || v === 3 ? C.dusk : wood;
        }
        return overgrown(u, v) ? leaf : stone(u, v);
      }
      // One opening to a bay. A few have a torch burning behind them.
      if (open(u % 6, v)) {
        const id = floor * 64 + ((u / 6) | 0);
        const h = hash3(m.seed, id, face);
        return h < 0.22 || (h > 0.9 && hash3(m.seed + m.lightTick, id, face) < 0.5) ? lit : C.ink;
      }
      return overgrown(u, v) ? leaf : stone(u, v);
    };
  },

  roof(pb, m, z) {
    const t = m.traits;
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    const roof = ROOFS[t.pick(K.roofColor, ROOFS.length)];
    const banner = FLAGS[t.pick(K.accent, FLAGS.length)];

    pb.left(m.x, x1, y1, z, z + 4, battlement(shade(m.wall, L.left)));
    pb.right(x1, m.y, y1, z, z + 4, battlement(shade(m.wall, L.right)));
    pb.top(m.x, x1, m.y, y1, z + 2, (x, y) =>
      x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1 ? m.wall : shade(m.wall, 0.78),
    );

    if (m.slot !== 0) {
      // A tower: most wear a pointed roof, some stay open at the top.
      if (t.unit(K.wingRoof, m.slot) < 0.7) {
        const top = z + 2 + pyramid(pb, m.x + 1, m.y + 1, z + 2, m.w - 2, m.d - 2, roof, 3);
        if (t.unit(K.wingRoof, m.slot + 10) < 0.6) {
          flag(pb, m.x + (m.w >> 1), m.y + (m.d >> 1), top, banner, m.time + m.slot);
        }
      }
      return;
    }

    // The keep: a turret on every corner, and a great tower in the middle if there is room.
    const base = z + 2;
    const size = m.w >= 12 ? 4 : 3;
    const height = size === 4 ? 12 : 9;
    turret(pb, m, m.x, m.y, base, size, height, roof);
    turret(pb, m, x1 - size, m.y, base, size, height, roof);
    turret(pb, m, m.x, y1 - size, base, size, height, roof);
    const front = turret(pb, m, x1 - size, y1 - size, base, size, height, roof);
    if (m.w >= 15) {
      const cx = m.x + (m.w >> 1) - 3;
      const cy = m.y + (m.d >> 1) - 3;
      const top = turret(pb, m, cx, cy, base, 6, 18, roof);
      flag(pb, cx + 3, cy + 3, top, banner, m.time);
    } else {
      flag(pb, x1 - (size >> 1) - 1, y1 - (size >> 1) - 1, front, banner, m.time);
    }
  },

  annex: {
    roof(pb, m, z) {
      const x1 = m.x + m.w;
      const y1 = m.y + m.d;
      pb.left(m.x, x1, y1, z, z + 4, battlement(shade(m.wall, L.left)));
      pb.right(x1, m.y, y1, z, z + 4, battlement(shade(m.wall, L.right)));
      pb.top(m.x, x1, m.y, y1, z + 2, shade(m.wall, 0.78));
      if (m.traits.unit(K.wingRoof, m.seed) < 0.7) {
        const roof = ROOFS[m.traits.pick(K.roofColor, ROOFS.length)];
        pyramid(pb, m.x + 1, m.y + 1, z + 2, m.w - 2, m.d - 2, roof, 2);
      }
    },
  },

  workGround(s, x, y) {
    return !inMoat(s.built, x, y);
  },

  deliveryStrip(s) {
    const b = s.bounds;
    const x = Math.min(s.pile.x + 6, b.x1 - 16);
    const y = s.built.y1 + 2;
    if (!s.path || x + 16 <= s.path.x0 || x >= s.path.x1) {
      const truckX = Math.max(b.x0, x - 6);
      if (!s.path || truckX + 6 <= s.path.x0 || truckX >= s.path.x1) return { x, y, horizontal: true };
    }
    return { x: b.x1 - 16, y: b.y0, horizontal: true, truck: { x: b.x1 - 6, y: b.y0 + 8 } };
  },

  ground(pb, s) {
    drawGround(
      pb,
      s.bounds,
      [],
      {
        border: grass,
        yard: (x, y, h) => {
          if (inMoat(s.built, x, y)) return water(x, y, s.time);
          return h < 0.08 ? C.lime : h > 0.9 ? C.green : C.leaf;
        },
        // The way in crosses the moat on planks.
        walk: (_x, y) => shade(C.soil, y % 2 === 0 ? 1.15 : 0.95),
      },
      s.path,
    );
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.6, drawTree);
    drawBricks(pb, s.pile.x, s.pile.y);
  },
};
