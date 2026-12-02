import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { crackKey } from '../crack';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawLamp, drawSmoke, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { disc, masonry, pyramid, turned, water } from '../shapes';
import { K } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.greenhouse.palette)({
  'white iron': coats('#f2f3f0', '#e5e7e2', '#f7f8f5', '#d8dbd4', '#eceee9'),
  verdigris: coats('#5e9684', '#518776', '#6ca492', '#467767', '#588e7d'),
  'forest green': coats('#3f7356', '#35644a', '#4b8163', '#2c553e', '#3b6c51'),
  'red brick': coats('#b55d47', '#a4513d', '#c36c56', '#934633', '#ad5741'),
  'pale stone': coats('#dfd7c4', '#d2c9b4', '#e8e1d0', '#c4ba9f', '#d9d0bc'),
  'sky blue': coats('#6c9bc2', '#5f8db4', '#7ba9cf', '#527fa5', '#6594bb'),
  charcoal: coats('#4a5362', '#404856', '#566070', '#363d4a', '#454e5d'),
  terracotta: coats('#cd815c', '#bf7450', '#d88f6b', '#b06643', '#c67a56'),
});

interface PlantSpec {
  stem: Color;
  leafA: Color;
  leafB: Color;
  bloom: readonly Color[];
  spiky?: boolean;
  palm?: boolean;
}

const PLANTS = inOrder(CATALOG.greenhouse.plants)<PlantSpec>({
  palms: { stem: C.soil, leafA: C.green, leafB: C.lime, bloom: [C.sand], palm: true },
  flowers: { stem: C.green, leafA: C.leaf, leafB: C.green, bloom: [C.red, C.sand, C.orange, hex('#e86ca8'), C.white] },
  cactus: { stem: C.teal, leafA: C.green, leafB: C.lime, bloom: [C.orange, C.red, C.sand], spiky: true },
  jungle: { stem: C.soilDark, leafA: C.teal, leafB: C.lime, bloom: [C.red, C.orange], palm: true },
  ferns: { stem: C.soil, leafA: C.green, leafB: C.leaf, bloom: [C.lime] },
  orchids: { stem: C.soilDark, leafA: C.leaf, leafB: C.green, bloom: [C.white, hex('#e472b8'), C.sand] },
});

const FLOWERS = inOrder(CATALOG.greenhouse.flowers)<readonly Color[]>({
  mixed: [C.red, C.sand, C.orange, hex('#d96bb2'), C.sky],
  rose: [C.red, hex('#e26d8a'), hex('#f4a6b8')],
  sunflower: [C.sand, C.orange, hex('#f7e052')],
  lavender: [hex('#8c6ec8'), hex('#b194e3'), C.blue],
  tulip: [C.orange, C.red, C.sand],
  white: [C.white, hex('#e8eef5'), C.sand],
});

const GRAVEL = [hex('#dfd5c0'), hex('#cfc3ab'), hex('#eae2d0')];

/** Wing type: 0 = smaller glass house, 1 = brick potting shed, 2 = round pond house. */
function wingKind(m: MassView): number {
  return (m.slot + m.traits.pick(K.wingRoof, 3)) % 3;
}

function glassPane(m: MassView): Color {
  if (m.active) return hex('#ffe299');
  return m.traits.pick(K.glass, 2) === 0 ? hex('#a4dbe8') : hex('#9adbc8');
}

/** Back glass walls and interior floor so looking through the glass never shows empty sky. */
function drawGlassInteriorShell(pb: PixelBuffer, m: MassView, floor: number, z: number): void {
  const pane = glassPane(m);
  const backL = shade(pane, 0.72);
  const backR = shade(pane, 0.62);
  const ribL = shade(m.wall, 0.75);
  const ribR = shade(m.wall, 0.65);
  pb.left(m.x, m.x + m.w, m.y, z, z + FH, (u, v) => (v === 0 || v === FH - 1 || u % 4 === 0 ? ribL : backL));
  pb.right(m.x, m.y, m.y + m.d, z, z + FH, (u, v) => (v === 0 || v === FH - 1 || u % 4 === 0 ? ribR : backR));

  if (floor === 0) {
    const tileA = shade(C.concrete, 0.94);
    const tileB = shade(C.mist, 0.92);
    pb.top(m.x + 1, m.x + m.w - 1, m.y + 1, m.y + m.d - 1, z + 1, (x, y) => {
      const midX = Math.abs(x - (m.x + Math.floor(m.w / 2))) <= 1;
      const midY = Math.abs(y - (m.y + Math.floor(m.d / 2))) <= 1;
      if (midX || midY) return (x + y) % 2 === 0 ? tileA : tileB;
      return hash3(x, y, m.seed) < 0.25 ? C.soil : C.soilDark;
    });
  } else {
    // Upper iron gallery walkway around the open central atrium.
    const grate = shade(m.wall, 0.82);
    pb.top(m.x + 1, m.x + m.w - 1, m.y + 1, m.y + m.d - 1, z, (x, y) => {
      const edge = x === m.x + 1 || x === m.x + m.w - 2 || y === m.y + 1 || y === m.y + m.d - 2;
      return edge ? grate : SKIP;
    });
  }
}

/** Draws plants inside a finished glass floor, growing taller on upper stories up into the roof. */
function drawInteriorPlants(pb: PixelBuffer, m: MassView, floor: number, z: number): void {
  const spec = PLANTS[m.traits.pick(K.accent, PLANTS.length)];
  const finishedTop = floor === Math.floor(m.built + 1e-4) - 1 && Math.abs(m.built - m.target) <= 1e-3;
  const x0 = m.x + 1;
  const x1 = m.x + m.w - 1;
  const y0 = m.y + 1;
  const y1 = m.y + m.d - 1;

  for (let x = x0; x < x1; x += 2) {
    for (let y = y0; y < y1; y += 2) {
      const h = hash3(m.seed + floor * 17, x, y);
      if (h < 0.22) continue;
      const baseZ = z + (floor === 0 ? 1 : 0);
      const tall = floor >= 1 || (finishedTop && m.w >= 9 && x > x0 && y > y0 && x < x1 - 2 && y < y1 - 2);
      const stemH = tall ? (finishedTop ? 9 : 7) : 2 + Math.floor(h * 3);
      const cw = Math.min(2, x1 - x);
      const cd = Math.min(2, y1 - y);
      if (cw <= 0 || cd <= 0) continue;

      if (spec.spiky) {
        pb.box(x, y, baseZ, 1, 1, stemH, spec.leafB, shade(spec.leafA, L.left), shade(spec.stem, L.right));
        if (h > 0.65 && stemH >= 4) pb.point(x + 1, y, baseZ + stemH - 2, spec.leafA);
        if (h > 0.5) pb.point(x, y, baseZ + stemH, spec.bloom[Math.floor(h * 11) % spec.bloom.length]);
      } else {
        if (stemH > 3) {
          pb.box(x, y, baseZ, 1, 1, stemH - 2, spec.stem, shade(spec.stem, L.left), shade(spec.stem, L.right));
        }
        const leafZ = baseZ + Math.max(0, stemH - 3);
        const leafH = spec.palm && tall ? 3 : 2;
        pb.box(x, y, leafZ, cw, cd, leafH, spec.leafB, shade(spec.leafA, L.left), shade(spec.leafA, L.right));
        if (spec.palm && tall) {
          pb.point(x - 0.5, y + 0.5, leafZ + leafH, spec.leafB);
          pb.point(x + cw, y + 0.5, leafZ + leafH, spec.leafA);
          pb.point(x + 0.5, y + cd, leafZ + leafH, spec.leafB);
        }
        if (h > 0.45) {
          const b = spec.bloom[Math.floor(h * 19) % spec.bloom.length];
          pb.point(x, y, leafZ + leafH, b);
        }
      }
    }
  }

  if (m.active) {
    const glow = hex('#fff0b3');
    pb.point(m.x + Math.floor(m.w / 2), m.y + Math.floor(m.d / 2), z + FH - 2, glow);
    if (m.w >= 12) {
      pb.point(m.x + 3, m.y + m.d - 3, z + FH - 2, glow);
      pb.point(m.x + m.w - 3, m.y + 3, z + FH - 2, glow);
    }
  }
}

/** Curved Victorian glass roof rising in tiers to a glazed lantern. */
function curvedGlassRoof(pb: PixelBuffer, m: MassView, z: number, grand: boolean): void {
  const glass = glassPane(m);
  const rib = shade(m.wall, 0.82);
  const variant = m.traits.pick(K.roof, 3);

  // Iron eaves cornice with cresting teeth.
  pb.box(m.x, m.y, z, m.w, m.d, 2, m.wall, shade(m.wall, L.left * 0.85), shade(m.wall, L.right * 0.85));
  for (let x = m.x; x < m.x + m.w; x += 2) pb.point(x, m.y + m.d, z + 2, rib);
  for (let y = m.y; y < m.y + m.d; y += 2) pb.point(m.x + m.w, y, z + 2, rib);

  let curZ = z + 2;
  /** One tier of the roof: upright at its foot and flatter with every step, like bent glass. */
  const vault = (from: number, to: number): void => {
    for (let k = from; k < to; k++) {
      const rw = m.w - 2 * k;
      const rd = m.d - 2 * k;
      if (rw <= 0 || rd <= 0) return;
      const h = Math.max(1, 5 - 2 * (k - from));
      // Ribs stand above each other from step to step.
      const side = (light: number) => (u: number, v: number): Color => {
        if ((u + 2 * k) % 8 === 0) return shade(rib, light);
        const leaf = k - from < 2 && hash3(m.seed + (light > L.right ? 1 : 2), (u + 2 * k) >> 1, (curZ + v) >> 1) < 0.2;
        return shade(leaf ? C.green : glass, light);
      };
      const corner = (x: number, y: number): boolean =>
        (x === m.x + k || x === m.x + m.w - k - 1) && (y === m.y + k || y === m.y + m.d - k - 1);
      pb.box(
        m.x + k,
        m.y + k,
        curZ,
        rw,
        rd,
        h,
        (x, y) => (variant === 1 && corner(x, y) ? rib : glass),
        side(L.left),
        side(L.right + 0.08),
      );
      curZ += h;
    }
  };
  if (!grand) {
    // A smaller glass house: one vault, closed by its ridge.
    vault(0, Math.max(2, Math.ceil(Math.min(m.w, m.d) / 2)));
    return;
  }

  const lw = m.w % 2 === 1 ? 3 : 4;
  const ld = m.d % 2 === 1 ? 3 : 4;
  const totalSteps = Math.max(2, Math.min((m.w - lw) / 2, (m.d - ld) / 2));
  const split = Math.max(1, Math.ceil(totalSteps / 2));

  vault(0, split);
  // Clerestory iron collar between roof tiers.
  const cw = m.w - 2 * split;
  const cd = m.d - 2 * split;
  if (cw >= lw && cd >= ld) {
    pb.box(
      m.x + split,
      m.y + split,
      curZ,
      cw,
      cd,
      2,
      m.wall,
      (u) => (u % 3 === 1 ? shade(glass, L.left) : shade(m.wall, L.left)),
      (u) => (u % 3 === 1 ? shade(glass, L.right) : shade(m.wall, L.right)),
    );
    curZ += 2;
  }
  vault(split, totalSteps);

  // Central Victorian glass lantern + spire.
  const lx = m.x + (m.w - lw) / 2;
  const ly = m.y + (m.d - ld) / 2;
  pb.box(
    lx,
    ly,
    curZ,
    lw,
    ld,
    5,
    m.wall,
    (u, v) => (u === 0 || u === lw * 2 - 1 || v === 4 ? shade(m.wall, L.left) : shade(glass, L.left + 0.06)),
    (u, v) => (u === 0 || u === ld * 2 - 1 || v === 4 ? shade(m.wall, L.right) : shade(glass, L.right + 0.1)),
  );
  curZ += 5;
  const capH = pyramid(pb, lx, ly, curZ, lw, ld, m.wall, 2);
  for (let s = 0; s < 4; s++) pb.point(lx + lw / 2, ly + ld / 2, curZ + capH + s, rib);

  if (variant === 2 && m.w >= 12) {
    for (const [fx, fy] of [[m.x + 1, m.y + m.d - 1], [m.x + m.w - 1, m.y + 1], [m.x + m.w - 1, m.y + m.d - 1]]) {
      for (let s = 0; s < 4; s++) pb.point(fx, fy, z + 2 + s, rib);
    }
  }
}

/** Round pond house wing: circular colonnade pavilion over a water-lily basin. */
function pondHouseShape(pb: PixelBuffer, m: MassView, floor: number, z: number): boolean {
  const cx = m.x + m.w / 2;
  const cy = m.y + m.d / 2;
  const r = Math.min(m.w, m.d) / 2 - 0.5;
  const glass = glassPane(m);

  if (floor === 0) {
    pb.top(m.x, m.x + m.w, m.y, m.y + m.d, z + 1, (x, y) => ((x + y) % 2 === 0 ? C.concrete : C.mist));
    turned(
      pb,
      cx,
      cy,
      (k) => ({ r: (r - 0.8) * (1 - k), z: z + 2 }),
      Math.ceil(r * 4),
      (angle) => {
        const lily = Math.floor(angle * 7) % 3 === 0 && angle > 0.2 && angle < 0.7;
        return lily ? (angle > 0.45 && angle < 0.52 ? hex('#f28cb8') : C.leaf) : water(Math.round(cx + angle * 5), Math.round(cy), m.time);
      },
    );
  }

  turned(
    pb,
    cx,
    cy,
    (k) => ({ r, z: z + k * (FH - 1) }),
    FH - 1,
    (angle, at) => {
      const v = Math.floor(at - z);
      if (v <= 1 || v === FH - 1) return shade(m.wall, 0.88);
      const col = Math.abs(((angle * 8) % 1) - 0.5) < 0.14;
      if (col) return m.wall;
      return m.active && v >= 5 ? glass : SKIP;
    },
    m,
  );
  if (floor >= Math.floor(m.built + 1e-4) - 1) disc(pb, cx, cy, z + FH, r, shade(m.wall, 0.92));
  return true;
}

function pondHouseRoof(pb: PixelBuffer, m: MassView, z: number): void {
  const cx = m.x + m.w / 2;
  const cy = m.y + m.d / 2;
  const r = Math.min(m.w, m.d) / 2;
  const glass = glassPane(m);
  const high = Math.min(12, Math.round(r * 2.1));
  turned(
    pb,
    cx,
    cy,
    (k) => ({ r: r * Math.cos((k * Math.PI) / 2), z: z + high * Math.sin((k * Math.PI) / 2) }),
    Math.ceil(r * 5),
    (angle, at) => (at < z + 1 || Math.floor(angle * 12) % 3 === 0 ? m.wall : glass),
  );
  for (let s = 0; s < 3; s++) pb.point(cx, cy, z + high + s, m.wall);
}

/** Animated butterfly fluttering above the garden when active. */
function drawButterfly(pb: PixelBuffer, x: number, y: number, z: number, color: Color, time: number, phase: number): void {
  const open = Math.floor(time * 9 + phase) % 2 === 0;
  pb.point(x, y, z, C.ink);
  if (open) {
    pb.point(x - 0.35, y + 0.35, z + 0.5, color);
    pb.point(x + 0.35, y - 0.35, z + 0.5, shade(color, 0.9));
  } else {
    pb.point(x, y, z + 1, color);
  }
}

/** Animated water sprinkler spray arc when active, or brass nozzle when idle. */
function drawSprinkler(pb: PixelBuffer, x: number, y: number, z: number, active: boolean, time: number, phase: number): void {
  pb.point(x, y, z, C.sand);
  if (!active) return;
  for (let arm = 0; arm < 4; arm++) {
    const a = (arm * Math.PI) / 2 + time * 1.6 + phase;
    for (let drop = 0; drop < 3; drop++) {
      const p = (time * 1.4 + phase + drop * 0.33) % 1;
      const dist = p * 2.4;
      const arc = 4 * p * (1 - p) * 4.5;
      pb.point(x + Math.cos(a) * dist, y + Math.sin(a) * dist, z + 0.5 + arc, p < 0.5 ? C.white : C.cyan);
    }
  }
}

/** A Victorian botanical glasshouse: tiered curved glass roofs, visible interior plants, varied wings, and formal parterre gardens. */
export const greenhouse: Archetype = {
  id: 'greenhouse',
  label: 'Botanical garden',
  palettes: PALETTES,
  cap: [4, 2],
  clearance: () => 52,

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const kind = m.slot === 0 ? 0 : wingKind(m);

    // Brick potting shed wing.
    if (kind === 1) {
      const brick = masonry(m.seed + face, shade(hex('#b85d46'), light), shade(hex('#9c4b37'), light), shade(C.sand, light * 0.7), 3, 5);
      const wood = shade(C.soilDark, light);
      const pane = shade(m.active ? C.sand : C.teal, light);
      return (u, v) => {
        if (v === 0 || v === FH - 1) return shade(C.slate, light);
        const k = u % 6;
        if (k >= 1 && k <= 4 && v >= 2 && v <= 5) {
          if (k === 1 || k === 4 || v === 2 || v === 5) return wood;
          return pane;
        }
        // Terracotta pots on the sill.
        if (v === 1 && (k === 2 || k === 3)) return shade(C.orange, light);
        return brick(u, v);
      };
    }

    // Iron-and-glass conservatory walls (main building & glasshouse wings).
    const frame = shade(m.wall, light);
    const trim = shade(m.wall, light * 0.8);
    const glint = shade(m.active ? hex('#fff2bd') : C.white, light);
    const style = t.pick(K.window, 3);
    const maxU = 2 * (face === 0 ? m.w : m.d) - 1;
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;

    const half = face === 0 ? m.w : m.d;

    return (u, v) => {
      // Clear panes are left out of the wall, so a crack has to be drawn on them here.
      if (m.cracks?.has(crackKey(face, u - half, floor * FH + v))) return C.ink;
      const dx = u - door;
      if (dx >= -3 && dx <= 3 && v <= 6) {
        if (dx === -3 || dx === 3 || v === 6 || dx === 0) return trim;
        return m.active ? glint : SKIP;
      }
      if (u === 0 || u === maxU) return frame;
      if (floor === 0 && v <= 1) return trim;
      if (v === FH - 1) return frame;
      if (u % 4 === 0) return frame;
      // Arched or diamond window tracery near the top of each floor.
      if (style === 0 && v === 6 && (u % 4 === 1 || u % 4 === 3)) return frame;
      if (style === 1 && v === 6 && u % 4 === 1) return frame;
      if (style === 2 && ((u + v) % 4 === 0 && v >= 4)) return frame;
      // Subtle diagonal glass reflections; clear panes return SKIP to reveal interior plants.
      if ((u + v) % 7 === 0 && v >= 2 && v <= 5) return glint;
      return SKIP;
    };
  },

  shape(pb, m, floor, z) {
    if (m.slot > 0 && wingKind(m) === 2) return pondHouseShape(pb, m, floor, z);
    return false;
  },

  trim(pb, m, floor, z) {
    const kind = m.slot === 0 ? 0 : wingKind(m);
    if (kind !== 0) return;
    drawGlassInteriorShell(pb, m, floor, z);
    drawInteriorPlants(pb, m, floor, z);
  },

  roof(pb, m, z) {
    if (m.slot === 0) {
      curvedGlassRoof(pb, m, z, true);
      return;
    }
    const kind = wingKind(m);
    if (kind === 2) {
      pondHouseRoof(pb, m, z);
      return;
    }
    if (kind === 1) {
      // Pitched terracotta/slate roof + smoking chimney on the brick potting shed.
      const roofCol = m.traits.chance(K.roofColor, 0.5) ? hex('#a84d3a') : C.slate;
      pyramid(pb, m.x, m.y, z, m.w, m.d, roofCol, 2);
      const cx = m.x + 1;
      const cy = m.y + 1;
      pb.box(cx, cy, z + 3, 1, 1, 5, C.red, shade(C.red, L.left), shade(C.red, L.right));
      if (m.active) drawSmoke(pb, cx, cy, z + 8, m.time, false);
      return;
    }
    curvedGlassRoof(pb, m, z, false);
  },

  ground(pb, s, pads) {
    const t = s.traits;
    const blossoms = FLOWERS[t.pick(K.trim, FLOWERS.length)];
    const layout = t.pick(K.hut, 3);
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        walk: (_x, _y, h) => GRAVEL[Math.floor(h * GRAVEL.length)],
        yard: (x, y, h) => {
          const rx = x - s.bounds.x0;
          const ry = y - s.bounds.y0;
          const gx = layout === 1 ? (rx + ry) % 6 : rx % 6;
          const gy = layout === 1 ? (rx - ry + 60) % 6 : ry % 6;
          if (gx === 0 || gy === 0) return GRAVEL[Math.floor(h * GRAVEL.length)];
          if (gx === 1 || gx === 5 || gy === 1 || gy === 5) return h < 0.25 ? C.leaf : C.green;
          if (layout === 2 && ((rx >> 2) + (ry >> 2)) % 2 === 0) return h < 0.2 ? C.leaf : C.green;
          if (h < 0.58) return blossoms[Math.floor(hash3(x, y, 19) * blossoms.length)];
          return h < 0.8 ? C.leaf : C.soilDark;
        },
      },
      s.path,
    );
  },

  props(pb, s) {
    const t = s.traits;
    const b = s.bounds;
    const blossoms = FLOWERS[t.pick(K.trim, FLOWERS.length)];
    drawSurroundings(pb, s, 0.45, drawTree);
    drawCrates(pb, s.pile.x, s.pile.y);
    if (s.path !== null) drawLamp(pb, s.path.x1 + 1, s.path.y0 + 3, s.active);

    // Ornamental stone sundial / urn in the front garden.
    const ux = Math.min(b.x1 - 5, s.built.x1 + 2);
    const uy = Math.max(b.y0 + 4, s.built.y0 + 3);
    if (ux > s.built.x1 && uy < s.hut.y - 2) {
      pb.box(ux, uy, 0, 1, 1, 3, C.white, shade(C.concrete, L.left), shade(C.concrete, L.right));
      pb.point(ux, uy, 3, C.sand);
    }

    // Sprinklers in the formal garden beds and inside the main conservatory.
    drawSprinkler(pb, Math.min(b.x1 - 5, s.built.x1 + 3), Math.min(b.y1 - 6, s.built.y1 - 2), 1, s.active, s.time, 0.2);
    drawSprinkler(pb, Math.max(b.x0 + 4, 3), Math.min(b.y1 - 6, s.built.y1 + 2), 1, s.active, s.time, 1.7);
    drawSprinkler(pb, Math.floor(s.tw / 2), Math.floor(s.tw / 2), 2, s.active, s.time, 0.9);

    // Butterflies fluttering over the garden and glasshouse when someone works.
    if (!s.active) return;
    const count = 6;
    for (let i = 0; i < count; i++) {
      const phase = i * 1.15;
      // They keep to the two sides in view: half of them over the left garden, half over the right.
      const speed = 0.5 + (i % 3) * 0.15;
      const along = 0.5 + 0.42 * Math.sin(s.time * speed + phase * 2);
      const out = 2 + Math.sin(s.time * 1.3 + phase) * 1.5;
      const cx = i % 2 === 0 ? b.x0 + along * (b.x1 - b.x0) : Math.min(b.x1 - 1, s.built.x1 + out);
      const cy = i % 2 === 0 ? Math.min(b.y1 - 1, s.built.y1 + out) : b.y0 + along * (b.y1 - b.y0);
      const bz = 7 + (i % 4) * 4 + Math.sin(s.time * 2.4 + phase) * 2;
      drawButterfly(pb, cx, cy, bz, blossoms[i % blossoms.length], s.time, phase);
    }
  },
};
