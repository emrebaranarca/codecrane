import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawLamp, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.theater.palette)({
  cream: coats('#efe3c8', '#e4d6b8', '#f5ecd7', '#d8c9a8', '#eaddc0'),
  midnight: coats('#3f4570', '#373c64', '#484f7d', '#2f3457', '#3b416a'),
  coral: coats('#e88f7c', '#dc826f', '#f09e8c', '#ce7562', '#e28976'),
  mint: coats('#a8d8c0', '#9acbb2', '#b8e2ce', '#8cbda4', '#a2d2ba'),
  'red brick': coats('#a8523f', '#994837', '#b7614d', '#8a3f2f', '#a14d3b'),
  sky: coats('#9fc6e4', '#91b9d8', '#afd2ec', '#83abca', '#99c0de'),
  violet: coats('#8f78b8', '#826bab', '#9d87c4', '#755f9d', '#8972b2'),
  sunset: coats('#eda25f', '#e09552', '#f5b173', '#d28745', '#e79c59'),
});
const NEON = inOrder(CATALOG.theater.neon)({
  pink: hex('#ff6ab4'),
  cyan: hex('#5ce8f5'),
  yellow: hex('#ffdc55'),
  green: hex('#6df58a'),
  red: hex('#ff5a5a'),
  white: hex('#fbfbf6'),
});
const CARPETS = [hex('#b8323c'), hex('#5a3f9a'), hex('#2f5fa8')];
const POSTERS = coats('#e0483c', '#3f74c4', '#f0b83a', '#4f9a68', '#8f5ab0');

/** Bulbs chasing each other along an edge. They run while work is going on and stand still otherwise. */
const bulb = (m: MassView, i: number): Color => {
  const step = m.active ? Math.floor(m.time * 8) : 0;
  return (i + step) % 3 === 0 ? C.white : (i + step) % 3 === 1 ? C.sand : C.craneDark;
};

/** What is on a screen of w x h pixels, with its frame: the curtain while idle, a film while work is going on. */
function picture(m: MassView, w: number, h: number): (u: number, v: number) => Color {
  const t = m.traits;
  const curtain = CARPETS[t.pick(K.trim, CARPETS.length)];
  const film = t.pick(K.snow, 3);
  const at = m.time * 3;
  const low = (h - 15) >> 1;
  return (u, row) => {
    if (u === 0 || row === 0 || u === w - 1 || row === h - 1) return bulb(m, u + row);
    if (u === 1 || row === 1 || u === w - 2 || row === h - 2) return C.ink;
    const v = row - low;
    if (!m.active) return row === 2 ? C.crane : shade(curtain, [1.1, 0.95, 0.75, 0.95][u % 4]);
    const x = u - w / 2;
    if (film === 0) {
      // A car driving into the sunset.
      const road = Math.hypot(x, v - 5);
      const car = u - (2 + (Math.floor(at * 1.5) % (w + 4)) - 4);
      if (v === 4 && car >= 0 && car < 4) return C.red;
      if (v === 5 && (car === 1 || car === 2)) return C.white;
      if (v <= 3) return v === 2 && (u + Math.floor(at)) % 4 < 2 ? C.white : C.dusk;
      return road < 4.5 ? C.crane : v > 9 ? hex('#b0508a') : hex('#f0845a');
    }
    if (film === 1) {
      // A rocket among the stars.
      const y = v - 7 - Math.round(Math.sin(at / 3) * 2);
      if (y === 0 && x >= -3 && x <= 3) return C.white;
      if (Math.abs(y) === 1 && x >= -3 && x <= 0) return C.mist;
      if (y === 0 && x < -3 && x > -6 - (Math.floor(at * 2) % 2)) return C.crane;
      return hash3(u + Math.floor(at * 2), v, 5) < 0.07 ? C.white : C.navy;
    }
    // A whale in the sea.
    const swell = 6 + Math.round(Math.sin(u / 3 + at / 2));
    const back = Math.hypot((x - Math.sin(at / 5) * 3) / 1.8, v - 6);
    if (back < 2.9 && v >= 5) return v < 7 ? C.mist : C.slate;
    return v <= swell ? (v === swell ? C.cyan : C.blue) : hex('#bfe6ee');
  };
}

/** A searchlight on the roof, its beam swinging across the sky. */
function searchlight(pb: PixelBuffer, m: MassView, x: number, y: number, z: number, phase: number): void {
  pb.box(x, y, z, 1, 1, 2, C.slate, C.dusk, C.ink);
  if (!m.active) return;
  const lean = Math.sin(m.time * 0.9 + phase) * 0.5;
  for (let k = 3; k < 26; k++) {
    const spread = k / 7;
    for (let s = -spread; s <= spread; s += 0.5) {
      // Dots that thin out with height, so the sky shows through.
      if ((Math.round(s * 2) + k) % (k < 14 ? 2 : 3) !== 0) continue;
      const along = (k * lean + s) / 4;
      pb.point(x + 0.5 + along, y + 0.5 - along, z + k, k < 12 ? C.white : C.sand);
    }
  }
}

/** A theater: a lit marquee over the door, a neon sign up the front, posters, and searchlights on opening night. */
export const theater: Archetype = {
  id: 'theater',
  label: 'Theater',
  palettes: PALETTES,
  cap: [4, 2],
  clearance: () => 44,

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const groove = shade(m.wall, light * 0.86);
    const raised = shade(m.wall, light * 1.1);
    const neon = NEON[t.pick(K.accent, NEON.length)];
    const floors = Math.max(1, Math.round(m.target));
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const style = t.pick(K.window, 3);

    return (u, v) => {
      const dx = u - door;
      if (dx >= -5 && dx < 5 && v <= 5) return v === 5 ? groove : dx % 2 === 0 ? shade(C.craneDark, light) : lit;
      if (floor === 0) {
        // Posters in lit frames.
        const k = u % 12;
        if (v === 0) return shade(C.dusk, light);
        if (k >= 4 && k <= 8 && v >= 1 && v <= 6) {
          if (k === 4 || k === 8 || v === 1 || v === 6) return shade(C.craneDark, light);
          const picture = Math.floor(hash3(m.seed, (u / 12) | 0, face) * POSTERS.length);
          return shade(hash3(m.seed, u, v) < 0.3 ? C.white : POSTERS[picture], light + 0.1);
        }
        return wall;
      }
      // A line of neon along the top.
      if (floor === floors - 1 && v === FH - 2) return m.active || m.blink ? neon : shade(neon, 0.6);
      if (style === 0) return u % 6 === 0 ? raised : u % 6 === 1 ? groove : wall;
      if (style === 1) return v % 4 === 0 ? groove : wall;
      if (u % 6 >= 2 && u % 6 <= 4 && v >= 2 && v <= 4) {
        return hash3(m.seed, floor * 64 + ((u / 6) | 0), face) < (m.active ? 0.6 : 0.2) ? lit : shade(C.navy, light);
      }
      return v === 0 ? groove : wall;
    };
  },

  trim(pb, m, floor, z) {
    const t = m.traits;
    const neon = NEON[t.pick(K.accent, NEON.length)];
    const y1 = m.y + m.d;
    if (floor === 0 && m.door >= 0) {
      // The marquee: a white board with a line of letters, edged with bulbs.
      const w = Math.min(m.w, 9);
      const x = Math.max(m.x, Math.min(m.x + m.w - w, m.x + Math.round(m.door / 2 - w / 2)));
      const board = (light: number, seed: number) => (u: number, v: number): Color => {
        if (v === 0 || v === 4) return bulb(m, u);
        return v === 2 && hash3(m.seed + seed, u, 3) < 0.6 ? C.ink : shade(C.white, light + 0.1);
      };
      pb.box(x, y1, z + FH - 2, w, 2, 5, shade(neon, 0.75), board(L.left, 1), board(L.right + 0.1, 2));
    }
    // The blade sign climbs the front corner, floor by floor.
    if (m.slot === 0 && floor >= 1) {
      const x = m.x + m.w;
      const glow = (light: number) => (u: number, v: number): Color => {
        if (u === 0 || u === 3) return bulb(m, v + floor * FH);
        return v % 4 === 0 ? shade(C.dusk, 1) : shade(neon, light + 0.1);
      };
      pb.box(x, y1 - 2, z, 2, 1, FH, neon, glow(L.left), (_u, v) => (v % 4 === 0 ? C.dusk : shade(neon, L.right)));
    }
  },

  roof(pb, m, z) {
    const t = m.traits;
    const x1 = m.x + m.w;
    const y1 = m.y + m.d;
    const neon = NEON[t.pick(K.accent, NEON.length)];
    // A pale edge around a darker roof.
    const edge = (x: number, y: number): Color =>
      x === m.x || x === x1 - 1 || y === m.y || y === y1 - 1 ? shade(m.wall, 1.08) : shade(m.wall, (x + y) % 6 === 0 ? 0.72 : 0.76);
    pb.box(m.x, m.y, z, m.w, m.d, 1, edge, shade(m.wall, L.left * 1.1), shade(m.wall, L.right * 1.1));
    if (m.slot !== 0) return;

    // The screen over the front, between stepped shoulders.
    const kind = t.pick(K.roof, 3);
    const wide = Math.min(m.w - 2, 18);
    const tall = wide >= 12 ? 20 : 15;
    const left = m.x + Math.round((m.w - wide) / 2);
    const front = shade(m.wall, L.left);
    for (let k = 1; k <= 2; k++) {
      const x = Math.max(m.x, left - 2 * k);
      const high = k === 1 ? tall - 7 : tall - 12;
      pb.box(x, y1 - 2, z + 1, Math.min(x1, left + wide + 2 * k) - x, 1, high, neon, (_u, v) => (v === high - 1 ? neon : front), shade(m.wall, L.right));
    }
    pb.box(left, y1 - 2, z + 1, wide, 1, tall, C.craneDark, picture(m, 2 * wide, tall), shade(C.craneDark, L.right));
    if (kind === 2) {
      // Letters on a rack along the other side.
      const long = Math.min(m.d - 4, 10);
      if (long >= 4) {
        const word = (u: number, v: number): number => {
          if (v < 2) return u % 6 === 0 ? C.dusk : SKIP;
          if (u % 4 === 3) return SKIP;
          const on = hash3(m.seed, u >> 2, (v - 2) * 4 + (u % 4)) < 0.4 || u % 4 === 0 || v === 2 || v === 7;
          return on ? (m.active || m.blink ? neon : shade(neon, 0.65)) : SKIP;
        };
        pb.right(x1 - 1, m.y + 1, m.y + 1 + long, z + 1, z + 9, word);
      }
    }
    if (kind !== 2) {
      // The fly tower over the stage, at the back.
      const w = Math.max(5, Math.round(m.w * 0.55));
      const d = Math.max(4, Math.round(m.d * 0.35));
      const x = m.x + ((m.w - w) >> 1);
      const rib = (light: number) => (u: number): Color => shade(m.wall, u % 4 === 0 ? light * 0.85 : light);
      pb.box(x, m.y + 1, z + 1, w, d, 10, shade(m.wall, 0.9), rib(L.left), rib(L.right));
    }
    searchlight(pb, m, m.x + 1, y1 - 3, z + 1, 0);
    searchlight(pb, m, x1 - 2, m.y + 1, z + 1, 2.4);
  },

  ground(pb, s, pads) {
    const t = s.traits;
    const b = s.bounds;
    const carpet = CARPETS[t.pick(K.trim, CARPETS.length)];
    const floor = [hex('#8a8f9e'), hex('#b7a994'), hex('#6f7488')][t.pick(K.hut, 3)];
    drawGround(
      pb,
      b,
      pads,
      {
        border: grass,
        yard: (x, y, h) => {
          // The street along the front.
          if (y >= b.y1 - 6 && y < b.y1 - 2) return y === b.y1 - 4 && x % 4 < 2 ? C.white : C.dusk;
          return (x + y) % 4 === 0 ? shade(floor, 0.92) : h > 0.95 ? shade(floor, 1.1) : floor;
        },
        walk: (x) => (s.path !== null && (x === s.path.x0 || x === s.path.x1 - 1) ? carpet : shade(carpet, 1.15)),
      },
      s.path,
    );
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.3, drawTree);
    drawCrates(pb, s.pile.x, s.pile.y);
    if (s.path !== null) {
      for (const x of [s.path.x0 - 1, s.path.x1]) drawLamp(pb, x, s.path.y0 + 4, true);
    }
  },
};
