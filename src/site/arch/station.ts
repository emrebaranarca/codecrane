import { type Color, type PixelBuffer, hex, shade } from '../../engine/pixels';
import { hash3 } from '../../engine/hash';
import { type Archetype, FH, type MassView, type Scene } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass, soilSide } from '../draw-ground';
import { drawBush, drawCar, drawCrates, drawPine, drawSmoke, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { masonry, pyramid } from '../shapes';
import { K, type Traits } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.station.palette)({
  'red brick': coats('#b05a46', '#9f4e3c', '#bd6854', '#8e4434', '#a85441'),
  sandstone: coats('#dcc598', '#cfb787', '#e6d1a8', '#c0a775', '#d6be8f'),
  cream: coats('#ebe2cb', '#dfd5bc', '#f2ebda', '#d1c6ab', '#e5dcc4'),
  slate: coats('#7c8594', '#6f7887', '#8b94a3', '#626b79', '#757e8d'),
  'green iron': coats('#5a8870', '#4f7b64', '#67967d', '#446d58', '#54816a'),
  terracotta: coats('#cc805a', '#bf734e', '#d68e6a', '#b06541', '#c67a54'),
  white: coats('#eaebee', '#dcdfe3', '#f2f3f5', '#cdd1d6', '#e3e5e9'),
  navy: coats('#4a5c88', '#40517b', '#566895', '#36466d', '#455782'),
});

const TRAINS = inOrder(CATALOG.station.train)({
  steam: 0,
  'red commuter': 1,
  'high-speed': 2,
  freight: 3,
});

const ROOFS = inOrder(CATALOG.station.roof)({
  slate: hex('#56657c'),
  copper: hex('#5ea48e'),
  glass: hex('#9ad0e2'),
  red: hex('#b44c3c'),
  dark: hex('#3b4152'),
});

const PAVING: [Color, Color][] = [
  [hex('#cbbda4'), hex('#bcb096')],
  [hex('#b8bec7'), hex('#a8aeb8')],
  [hex('#c79c7e'), hex('#b88d70')],
];

const FREIGHT_BOXES = [C.red, C.sky, C.green, C.sand, C.orange];
const CAR_COLORS = [C.sand, C.white, C.red, C.sky];

/** Role of each wing slot so none look the same: 1 ticket hall, 2 engine shed, 3 signal box, 4 parcels hall. */
type WingKind = 'ticket' | 'shed' | 'signal' | 'parcels';
const wingKind = (slot: number): WingKind =>
  slot === 1 ? 'ticket' : slot === 2 ? 'shed' : slot === 3 ? 'signal' : 'parcels';

const archRise = (w: number): number => Math.min(15, Math.max(7, Math.round((w / 2) * 1.35)));
const isGlazedRoof = (t: Traits): boolean => t.pick(K.roofColor, ROOFS.length) === 2;

/** True if (du, dv) lies on a clock hand pointing at `angle` (0 = 12 o'clock, clockwise). */
function onHand(du: number, dv: number, angle: number, len: number, thick: number): boolean {
  const hx = Math.sin(angle) * len;
  const hy = Math.cos(angle) * len * 1.2;
  const q = Math.max(0, Math.min(1, (du * hx + dv * hy) / (hx * hx + hy * hy)));
  return Math.hypot(du - hx * q, dv - hy * q) <= thick;
}

/** Grand barrel-vault roof and a proud central clock gable facing the viewer. */
function stationRoof(pb: PixelBuffer, m: MassView, z: number): void {
  const t = m.traits;
  const glazed = isGlazedRoof(t);
  const roofBase = ROOFS[t.pick(K.roofColor, ROOFS.length)];
  const glass = m.active ? hex('#ffe39c') : hex('#9ad0e2');
  const rib = shade(m.wall, 0.7);
  const half = m.w / 2;
  const rise = archRise(m.w);

  pb.box(m.x, m.y, z, m.w, m.d, 1, shade(m.wall, 1.08), shade(m.wall, L.left * 0.85), shade(m.wall, L.right * 0.85));

  const height = (i: number): number => {
    const off = Math.abs(i + 0.5 - half) / half;
    return Math.max(2, Math.round(rise * Math.sqrt(Math.max(0, 1 - off * off))));
  };

  for (let i = 0; i < m.w; i++) {
    const h = height(i);
    const lantern = Math.abs(i + 0.5 - half) < Math.max(1.5, m.w * 0.18);
    const tone = 1 + (half - i) / (half * 10);
    pb.box(
      m.x + i,
      m.y,
      z + 1,
      1,
      m.d,
      h,
      (_x, y) => {
        if ((y - m.y) % 3 === 0) return rib;
        return glazed || lantern ? shade(glass, tone) : shade(roofBase, tone);
      },
      (u, v) => {
        if (v === h - 1 || (i % 3 === 0 && u === 0) || v % 5 === 4) return rib;
        return shade(glass, L.left);
      },
      (u) => (u % 6 === 5 ? rib : shade(glazed ? glass : roofBase, L.right + 0.08)),
    );
  }

  // Central clock gable rising from the front edge, facing the viewer.
  const cw = m.w <= 9 ? 5 : m.w <= 15 ? 7 : 8;
  const gx = m.x + Math.floor((m.w - cw) / 2);
  const gy = m.y + m.d - 2;
  const pedH = rise + 5;
  const bezelStyle = t.pick(K.trim, 3);
  const bezel = bezelStyle === 0 ? C.dusk : bezelStyle === 1 ? C.craneDark : shade(m.wall, 0.65);
  const darkDial = bezelStyle === 2;
  const dial = darkDial ? C.dusk : m.active ? hex('#fff4cc') : C.white;
  const handColor = darkDial ? C.sand : C.ink;

  const ru = m.w <= 9 ? 3.7 : m.w <= 15 ? 4.8 : 5.5;
  const rv = ru * 1.2;
  const uc = cw - 0.5;
  const vc = Math.max(rv + 1.5, Math.round(pedH * 0.56));
  const minAngle = m.time * 0.55 + 0.9;
  const hourAngle = m.time * 0.046 - 0.9;
  const handThick = m.w <= 9 ? 0.56 : 0.66;

  const clockFace = (u: number, v: number): Color => {
    if (v === pedH - 1 || u === 0 || u === 2 * cw - 1) return shade(m.wall, L.left * 0.85);
    const du = u - uc;
    const dv = v - vc;
    const d = Math.hypot(du / ru, dv / rv);
    if (d > 1.02) return shade(m.wall, L.left);
    if (d >= 0.82) return bezel;
    if (onHand(du, dv, minAngle, ru * 0.74, handThick)) return handColor;
    if (onHand(du, dv, hourAngle, ru * 0.5, handThick + 0.06)) return handColor;
    if (Math.hypot(du, dv) < 0.7) return C.crane;
    if (d > 0.62 && (Math.abs(du) < 0.55 || Math.abs(dv) < 0.55)) return bezel;
    return shade(dial, L.left + 0.12);
  };

  pb.box(gx, gy, z + 1, cw, 2, pedH, shade(m.wall, 1.05), clockFace, shade(m.wall, L.right));
  const capW = Math.max(3, cw - 2);
  const capX = gx + Math.floor((cw - capW) / 2);
  const capRoof = glazed ? C.slate : roofBase;
  pb.box(capX, gy, z + 1 + pedH, capW, 2, 2, capRoof, shade(capRoof, L.left), shade(capRoof, L.right));
  const midX = capX + Math.floor(capW / 2);
  for (let k = 0; k < 4; k++) pb.point(midX, gy + 1, z + 3 + pedH + k, k === 3 ? C.sand : C.dusk);
}

/** Clerestory engine-shed roof with smoke stacks. */
function shedRoof(pb: PixelBuffer, m: MassView, z: number, color: Color): void {
  const longX = m.w >= m.d;
  pb.box(m.x, m.y, z, m.w, m.d, 2, color, shade(color, L.left), shade(color, L.right));
  const cw = longX ? m.w - 2 : Math.max(2, Math.floor(m.w / 2));
  const cd = longX ? Math.max(2, Math.floor(m.d / 2)) : m.d - 2;
  const cx = m.x + Math.floor((m.w - cw) / 2);
  const cy = m.y + Math.floor((m.d - cd) / 2);
  const glass = m.active ? C.sand : C.navy;
  pb.box(
    cx,
    cy,
    z + 2,
    cw,
    cd,
    3,
    shade(color, 1.08),
    (u, v) => (v === 1 && u % 3 !== 0 ? glass : shade(m.wall, L.left)),
    (u, v) => (v === 1 && u % 3 !== 0 ? shade(glass, 0.85) : shade(m.wall, L.right)),
  );
  for (const offset of [0.3, 0.7]) {
    const sx = longX ? m.x + Math.round(m.w * offset) : cx + 1;
    const sy = longX ? cy + 1 : m.y + Math.round(m.d * offset);
    pb.box(sx, sy, z + 5, 1, 1, 3, C.dusk, C.slate, C.ink);
    if (m.active) drawSmoke(pb, sx, sy, z + 8, m.time + offset * 3, false);
  }
}

/** Overhanging hipped signal-box roof with a semaphore arm on top. */
function signalRoof(pb: PixelBuffer, m: MassView, z: number, color: Color): void {
  pb.box(m.x, m.y, z, m.w, m.d, 1, shade(color, 0.85), shade(color, L.left * 0.85), shade(color, L.right * 0.85));
  const h = pyramid(pb, m.x, m.y, z + 1, m.w, m.d, color, 2);
  const cx = m.x + Math.floor(m.w / 2);
  const cy = m.y + Math.floor(m.d / 2);
  const top = z + 1 + h;
  for (let k = 0; k < 8; k++) pb.point(cx, cy, top + k, C.dusk);
  pb.point(cx, cy, top + 8, m.active ? C.lime : C.red);
  // Semaphore blade: angled up when active, horizontal when idle.
  for (let s = 1; s <= 4; s++) {
    const lift = m.active ? Math.floor(s / 2) : 0;
    pb.point(cx - s * 0.5, cy, top + 6 + lift, s === 2 ? C.white : C.red);
  }
}

/** Ticket hall pitched roof with a central skylight lantern. */
function ticketRoof(pb: PixelBuffer, m: MassView, z: number, color: Color): void {
  const span = Math.min(m.d, 9);
  const steps = Math.min(3, Math.ceil(span / 2));
  const rise = 2;
  for (let k = 0; k < steps && m.w - 2 * k > 0 && m.d - 2 * k > 0; k++) {
    const w = m.w - 2 * k;
    const d = m.d - 2 * k;
    pb.box(m.x + k, m.y + k, z + k * rise, w, d, rise, color, shade(color, L.left), shade(color, L.right));
  }
  const top = z + steps * rise;
  if (m.w >= 6 && m.d >= 6) {
    const lw = Math.min(4, Math.max(2, m.w - 2 * steps));
    const lx = m.x + Math.floor((m.w - lw) / 2);
    const ly = m.y + Math.floor(m.d / 2) - 1;
    const glow = m.active ? C.sand : C.navy;
    pb.box(lx, ly, top, lw, 2, 2, shade(color, 1.1), glow, shade(glow, 0.85));
  }
}

/** A train station: grand arched hall with moving clock, varied railway wings, platform, and a train loop. */
export const station: Archetype = {
  id: 'station',
  scaffoldAtBase: true,
  label: 'Train station',
  palettes: PALETTES,
  cap: [3, 2],
  clearance: () => 42,

  facade(m, floor, face) {
    const t = m.traits;
    const light = face === 0 ? L.left : L.right;
    const wall = shade(m.wall, light);
    const trim = shade(m.wall, light * 0.78);
    const hi = shade(m.wall, light * 1.1);
    const lit = shade(C.sand, face === 0 ? 1 : 0.9);
    const glass = shade(C.navy, face === 0 ? 1 : 0.82);
    const share = m.active ? 0.88 : 0.18;
    const winStyle = t.pick(K.window, 3);
    const door = floor === 0 && face === 0 && m.door >= 0 ? m.door : -99;
    const width = 2 * (face === 0 ? m.w : m.d);
    const isLit = (id: number): boolean => hash3(m.seed, floor * 64 + id, face) < share;

    if (m.slot !== 0) {
      const role = wingKind(m.slot);
      const floors = Math.max(1, Math.round(m.target));
      if (role === 'signal') {
        const brick = masonry(m.seed, wall, shade(m.wall, light * 0.9), trim, 3, 5);
        return (u, v) => {
          const cabin = floors === 1 ? v >= 3 : floor >= 1;
          if (cabin) {
            if (v === FH - 1 || (floors === 1 && v === 3)) return trim;
            if (u === 0 || u === width - 1 || u % 4 === 0) return hi;
            return m.active ? lit : glass;
          }
          if (floor === 0 && face === 0 && u >= 2 && u <= 4 && v <= 5) return v === 5 ? trim : C.dusk;
          return brick(u, v);
        };
      }
      if (role === 'shed') {
        const shedDoor = shade(C.slate, light);
        return (u, v) => {
          if (v === 0) return trim;
          if (floor === 0) {
            const bay = u % 10;
            if (u >= 2 && u < width - 2 && bay >= 2 && bay <= 7 && v <= 6) {
              if (v === 6 && (bay === 2 || bay === 7)) return wall;
              if (bay === 2 || bay === 7) return trim;
              return m.active && v >= 3 ? lit : u % 2 === 0 ? shade(shedDoor, 0.88) : shedDoor;
            }
            return v % 4 === 0 ? trim : wall;
          }
          if (u % 6 >= 2 && u % 6 <= 4 && v >= 2 && v <= 5) return isLit((u / 6) | 0) ? lit : glass;
          return wall;
        };
      }
      if (role === 'parcels') {
        const shutter = shade(C.soil, light);
        return (u, v) => {
          if (v === 0 || v === FH - 1) return trim;
          if (floor === 0 && u % 8 >= 2 && u % 8 <= 6 && v >= 1 && v <= 5) {
            if (v === 5) return trim;
            return v % 2 === 0 ? shade(shutter, 0.85) : shutter;
          }
          if (u % 6 >= 2 && u % 6 <= 3 && v >= 2 && v <= 5) return isLit((u / 6) | 0) ? lit : glass;
          return wall;
        };
      }
      return (u, v) => {
        const dx = u - door;
        if (dx >= -3 && dx < 3 && v <= 5) return dx === -3 || dx === 2 || v === 5 ? trim : lit;
        if (v === 0) return trim;
        const k = u % 6;
        if (k >= 1 && k <= 4 && v >= 2 && v <= 6) {
          if (v === 6 && (k === 1 || k === 4)) return wall;
          return isLit((u / 6) | 0) ? lit : glass;
        }
        return k === 0 ? hi : wall;
      };
    }

    return (u, v) => {
      const dx = u - door;
      if (dx >= -4 && dx < 4 && v <= 6) {
        if (dx === -4 || dx === 3 || v === 6) return hi;
        return dx === -1 || dx === 0 ? C.dusk : lit;
      }
      if (v === 0) return trim;
      const k = u % 6;
      if (k === 0) return hi;
      if (winStyle === 2) {
        if (k >= 1 && k <= 4 && v >= 1 && v <= 6) return isLit((u / 6) | 0) ? lit : glass;
      } else if (winStyle === 1) {
        if ((k === 1 || k === 2 || k === 4 || k === 5) && v >= 2 && v <= 6) return isLit((u / 6) | 0) ? lit : glass;
      } else {
        if (k >= 1 && k <= 4 && v >= 1 && v <= 6) {
          if (v === 6 && (k === 1 || k === 4)) return wall;
          return isLit((u / 6) | 0) ? lit : glass;
        }
      }
      return wall;
    };
  },

  trim(pb, m, floor, z) {
    const t = m.traits;
    const roof = ROOFS[t.pick(K.roofColor, ROOFS.length)];
    const y1 = m.y + m.d;
    if (m.slot === 0 && floor === 0 && m.door >= 0) {
      const w = Math.min(m.w, 6);
      const x = Math.max(m.x, Math.min(m.x + m.w - w, m.x + Math.round(m.door / 2 - w / 2)));
      pb.box(x, y1, z + FH - 2, w, 1, 2, shade(roof, 1.05), shade(C.craneDark, L.left), shade(roof, L.right));
    }
    if (m.slot === 1 && floor === 0) {
      pb.box(m.x, y1, z + FH - 2, m.w, 1, 1, roof, shade(roof, L.left), shade(roof, L.right));
    }
    if (m.slot === 3) {
      const floors = Math.max(1, Math.round(m.target));
      if ((floors === 1 && floor === 0) || (floors >= 2 && floor === 1)) {
        const ledgeZ = floors === 1 ? z + 3 : z;
        pb.box(m.x, y1, ledgeZ, m.w, 1, 1, shade(C.soil, 1.1), shade(C.soilDark, L.left), shade(C.soilDark, L.right));
      }
    }
  },

  roof(pb, m, z) {
    if (m.slot === 0) {
      stationRoof(pb, m, z);
      return;
    }
    const t = m.traits;
    const roof = isGlazedRoof(t) ? C.slate : ROOFS[t.pick(K.roofColor, ROOFS.length)];
    const role = wingKind(m.slot);
    if (role === 'shed') {
      shedRoof(pb, m, z, shade(roof, 0.9));
      return;
    }
    if (role === 'signal') {
      signalRoof(pb, m, z, roof);
      return;
    }
    if (role === 'parcels') {
      const longX = m.w >= m.d;
      const span = longX ? m.d : m.w;
      for (let k = 0; 2 * k < span; k++) {
        const x = longX ? m.x : m.x + k;
        const y = longX ? m.y + k : m.y;
        const w = longX ? m.w : m.w - 2 * k;
        const d = longX ? m.d - 2 * k : m.d;
        pb.box(x, y, z + 2 * k, w, d, 2, shade(roof, 0.95), shade(m.wall, L.left), shade(m.wall, L.right));
      }
      return;
    }
    ticketRoof(pb, m, z, roof);
  },

  ground(pb, s, pads) {
    const b = s.bounds;
    const t = s.traits;
    const pileY = s.pile.y;
    const track0 = pileY + 3;
    const track1 = pileY + 6;
    const [pa, pbb] = PAVING[t.pick(K.hut, PAVING.length)];
    const pattern = t.pick(K.cornice, 3);
    const ballast = (_x: number, _y: number, h: number): Color =>
      h < 0.16 ? C.dusk : h > 0.88 ? C.mist : C.slate;

    const plaza = (x: number, y: number, h: number): Color => {
      if (pattern === 0) return ((x >> 1) + (y >> 1)) % 2 === 0 ? pa : pbb;
      if (pattern === 1) return x % 3 === 0 || y % 3 === 0 ? pbb : pa;
      return h < 0.18 ? pbb : h > 0.92 ? shade(pa, 1.08) : pa;
    };

    drawGround(
      pb,
      b,
      pads,
      {
        border: (x, y, h) => (y >= track0 && y < track1 ? ballast(x, y, h) : grass(x, y, h)),
        yard: (x, y, h) => {
          if (y >= track0 && y < track1) return ballast(x, y, h);
          if (y >= s.built.y0 && y < track0 && x >= b.x0 + 2 && x < b.x1 - 2) return plaza(x, y, h);
          return grass(x, y, h);
        },
        // Keep the walkway from overwriting the rail ballast.
        walk: (x, y, h) => (y >= track0 && y < track1 ? ballast(x, y, h) : y % 2 === 0 ? C.concrete : shade(C.concrete, 0.92)),
        side: (light, face) => {
          const soil = soilSide(light);
          return (u, v) => {
            const y = b.y1 - 1 - (u >> 1);
            if (face === 1 && y >= track0 && y < track1 && v === 5) return shade(C.slate, light);
            return soil(u, v);
          };
        },
      },
      s.path,
    );
  },

  workGround(s, _x, y) {
    return y < s.pile.y || y >= s.pile.y + 6;
  },

  deliveryStrip(s) {
    return { x: s.bounds.x1 - 8, y: Math.max(s.bounds.y0 + 1, s.pile.y - 20) };
  },

  props(pb, s) {
    const b = s.bounds;
    const t = s.traits;
    const pileY = s.pile.y;
    const track0 = pileY + 3;

    // Raised station platform beside the tracks, leaving s.pile (x = 0..5) clear.
    const px0 = 6;
    const px1 = b.x1 - 2;
    const platColor = PAVING[t.pick(K.hut, PAVING.length)][0];
    if (px1 > px0) {
      pb.box(
        px0,
        pileY,
        0,
        px1 - px0,
        3,
        3,
        (_x, y) => (y === pileY + 2 ? C.sand : platColor),
        (_u, v) => (v === 2 ? shade(C.white, L.left) : shade(C.slate, L.left)),
        (_u, v) => (v === 2 ? shade(C.white, L.right) : shade(C.slate, L.right)),
      );
      for (let lx = px0 + 2; lx < px1 - 2; lx += 8) {
        drawLampAt(pb, lx, pileY + 1, 3, s.active);
        if (lx + 4 < px1 - 2) {
          pb.box(lx + 2, pileY + 1, 3, 2, 1, 1, C.soil, shade(C.soilDark, L.left), shade(C.soilDark, L.right));
        }
      }
      const sigX = px1 - 1;
      for (let z = 3; z < 11; z++) pb.point(sigX, pileY + 2, z, C.dusk);
      pb.point(sigX, pileY + 2, 11, s.active ? C.lime : C.red);
      pb.point(sigX - 0.5, pileY + 2, 11, C.ink);
    }

    // Sleepers and rails running across the entire front of the plot.
    const tie = hex('#4e3324');
    for (let x = b.x0 + 0.5; x < b.x1 - 0.5; x += 1.25) {
      for (let y = track0 + 0.3; y <= track0 + 2.7; y += 0.25) {
        pb.point(x, y, 1, tie);
      }
    }
    for (let x = b.x0; x < b.x1 - 0.1; x += 0.25) {
      for (const ry of [track0 + 0.7, track0 + 2.2]) {
        pb.point(x, ry, 2, C.white);
        pb.point(x, ry + 0.2, 1, C.mist);
      }
    }

    drawTrain(pb, s, track0 + 0.5);
    drawCrates(pb, s.pile.x, s.pile.y);

    // Greenery and a taxi in visible clear spots around the plot.
    const plant = t.chance(K.trees, 0.35) ? drawPine : drawTree;
    const spots: [number, number][] = [
      [b.x1 - 4, b.y0 + 2],
      [b.x1 - 4, Math.max(b.y0 + 7, s.hut.y)],
      [b.x0, pileY],
    ];
    if (s.hut.y - 6 >= b.y0 + 6) spots.push([b.x1 - 4, s.hut.y - 6]);
    spots.forEach(([x, y], i) => {
      if (i > 1 && t.unit(K.trees, i + 1) > 0.7) return;
      if (t.unit(K.trees, i + 20) < 0.25) drawBush(pb, x + 1, y + 1);
      else plant(pb, x, y);
    });
    if (b.x1 - 11 > 18 && t.chance(K.extras, 0.6)) {
      drawCar(pb, b.x1 - 6, Math.max(b.y0 + 7, s.hut.y - 4), CAR_COLORS[t.pick(K.snow, CAR_COLORS.length)]);
    }
  },
};

function drawLampAt(pb: PixelBuffer, x: number, y: number, z0: number, lit: boolean): void {
  for (let z = 0; z < 6; z++) pb.point(x, y, z0 + z, C.dusk);
  pb.point(x, y, z0 + 6, lit ? C.sand : C.mist);
  pb.point(x + 0.5, y, z0 + 6, lit ? C.sand : C.mist);
}

/**
 * Draws the train along the front track, clipped strictly to the plot's x bounds
 * so it emerges cleanly at the left border and disappears at the right border.
 */
function drawTrain(pb: PixelBuffer, s: Scene, y0: number): void {
  const b = s.bounds;
  const t = s.traits;
  const kind = TRAINS[t.pick(K.accent, TRAINS.length)];
  const platLen = Math.max(8, b.x1 - 8);
  const count = platLen < 13 ? 2 : platLen < 19 ? 3 : 4;

  const lengths: number[] = [];
  for (let i = 0; i < count; i++) {
    const head = i === count - 1;
    if (head) lengths.push(kind === 0 ? 5.2 : 5.0);
    else if (kind === 0 && count >= 3 && i === count - 2) lengths.push(3.2);
    else lengths.push(4.6);
  }
  const gap = 0.55;
  const totalLen = lengths.reduce((a, c) => a + c, 0) + gap * (count - 1);
  const stopX = 6 + (platLen - totalLen) / 2;

  let tailX = stopX;
  if (s.active) {
    const p = (s.time % 10) / 10;
    const startX = b.x0 - totalLen - 1.5;
    const endX = b.x1 + 1.5;
    if (p < 0.34) {
      const k = p / 0.34;
      tailX = startX + (stopX - startX) * (1 - (1 - k) * (1 - k));
    } else if (p < 0.64) {
      tailX = stopX;
    } else if (p < 0.96) {
      const k = (p - 0.64) / 0.32;
      tailX = stopX + (endX - stopX) * (k * k);
    } else {
      return;
    }
  }

  let curX = tailX;
  for (let idx = 0; idx < count; idx++) {
    const len = lengths[idx];
    const head = idx === count - 1;
    const tender = kind === 0 && count >= 3 && idx === count - 2;
    drawCarriage(pb, curX, curX + len, y0, b.x0, b.x1, kind, head, tender, idx, s.active, s.time);
    curX += len + gap;
  }
}

function drawCarriage(
  pb: PixelBuffer,
  cx0: number,
  cx1: number,
  y0: number,
  minX: number,
  maxX: number,
  kind: number,
  head: boolean,
  tender: boolean,
  idx: number,
  active: boolean,
  time: number,
): void {
  if (cx1 <= minX || cx0 >= maxX - 0.1) return;
  const xStart = Math.max(cx0, minX);
  const xEnd = Math.min(cx1, maxX - 0.15);
  const y1 = y0 + 2.0;
  const yMid = (y0 + y1) / 2;
  const len = cx1 - cx0;
  const win = active ? C.sand : C.navy;
  const headlamp = active ? C.sand : C.mist;

  const paintVoxel = (dx: number, dy: number, dz: number, cut: boolean): Color | null => {
    if (cut) return C.ink;
    const isTop = dz >= 7;
    const isLeft = dy > y1 - 0.3;
    const light = isTop ? 1.05 : isLeft ? L.left : L.right;

    if (kind === 0) {
      // Steam engine, tender, and classic green coaches.
      if (head) {
        if (dz === 2) return dx > len - 0.6 ? C.red : Math.floor(dx * 2) % 2 === 0 ? C.red : C.ink;
        if (dx < 1.8) {
          if (dz === 8) return shade(C.dusk, light);
          if ((dz === 5 || dz === 6) && dx > 0.35 && dx < 1.4 && (isLeft || dx > 1.1)) return win;
          return shade(C.ink, light);
        }
        if (dz === 8) return null;
        if (dz === 7 && Math.abs(dy - yMid) > 0.5) return null;
        if (dz === 7) return shade(C.dusk, 1.1);
        if (dx > len - 0.45 && (dz === 4 || dz === 5) && Math.abs(dy - yMid) < 0.45) return headlamp;
        return Math.abs(dx - 2.9) < 0.25 || Math.abs(dx - 4.0) < 0.2 ? C.crane : shade(C.ink, light);
      }
      if (tender) {
        if (dz >= 7) return null;
        if (dz === 2) return C.ink;
        if (dz === 6 && dy > y0 + 0.25 && dy < y1 - 0.25 && dx > 0.3 && dx < len - 0.3) return C.ink;
        return shade(C.dusk, light);
      }
      if (dz === 8) return null;
      if (dz === 2) return C.ink;
      if (dz === 7) return shade(C.slate, 1.05);
      if ((dz === 4 || dz === 5) && dx > 0.5 && dx < len - 0.5 && Math.floor(dx * 2) % 2 === 0) return win;
      return shade(hex('#2f6e4e'), light);
    }

    if (kind === 1) {
      // Red commuter train with crisp white doors/stripe and pantograph.
      if (dz === 8) return head && dx > 1.0 && dx < 2.2 && Math.abs(dy - yMid) < 0.3 ? C.dusk : null;
      if (dz === 2) return C.ink;
      if (dz === 7) return shade(C.slate, light);
      const body = hex('#d43844');
      if (head && dx > len - 0.4 && dz === 3 && Math.abs(dy - yMid) < 0.5) return headlamp;
      if (dz === 3) return shade(C.white, light);
      if (dz === 4 || dz === 5) {
        if (head && dx > len - 0.9) return win;
        if (dx > 0.4 && dx < len - 0.4 && Math.floor(dx * 2.1) % 2 === 0) return win;
        return shade(body, light);
      }
      return shade(body, light);
    }

    if (kind === 2) {
      // Modern high-speed bullet train.
      if (dz === 8) return null;
      if (dz === 2) return C.ink;
      const fromNose = len - dx;
      if (head && fromNose < 1.9) {
        const slopeH = 3 + Math.round((fromNose / 1.9) * 4);
        if (dz > slopeH) return null;
        if (fromNose < 1.0 && Math.abs(dy - yMid) > 0.6) return null;
        if (dz === slopeH && fromNose >= 0.45 && fromNose <= 1.35) return C.navy;
        if (fromNose < 0.4 && dz === 3) return headlamp;
      }
      if (dz === 7) return shade(C.mist, light);
      if (dz === 3) return shade(C.blue, light);
      if ((dz === 4 || dz === 5) && dx > 0.3 && dx < len - (head ? 1.8 : 0.3) && Math.floor(dx * 2.4) % 3 !== 0) return win;
      return shade(C.white, light);
    }

    // Freight train: diesel switcher + container flatcars + brake van.
    if (head) {
      if (dz === 2) return C.ink;
      if (dx < 1.9) {
        if (dz === 8) return C.craneDark;
        if ((dz === 5 || dz === 6) && dx > 0.35 && dx < 1.5) return win;
        return shade(C.crane, light);
      }
      if (dz >= 7) return null;
      if (dx > len - 0.4 && dz === 3) return headlamp;
      return shade(dz === 4 ? C.dusk : C.orange, light);
    }
    if (dz === 8) return null;
    if (dz === 2) return C.ink;
    if (dz === 3) return shade(C.dusk, light);
    if (idx === 0) {
      // Red brake van at the rear with lit windows.
      if (dz === 7) return shade(C.slate, light);
      if ((dz === 4 || dz === 5) && dx > 0.8 && dx < len - 0.8) return win;
      return shade(C.red, light);
    }
    if (dz >= 4 && dz <= 7 && dx > 0.35 && dx < len - 0.35 && dy > y0 + 0.2 && dy < y1 - 0.2) {
      const box = FREIGHT_BOXES[(idx + (dx > len / 2 ? 1 : 0)) % FREIGHT_BOXES.length];
      return shade(box, dz === 7 ? 1.05 : light);
    }
    return null;
  };

  for (let px = xStart; px <= xEnd; px += 0.25) {
    const dx = px - cx0;
    const cut = (cx0 < minX && px < minX + 0.25) || (cx1 > maxX - 0.15 && px > maxX - 0.4);
    for (let py = y0; py <= y1; py += 0.25) {
      for (let dz = 2; dz <= 8; dz++) {
        const shell = cut || dz === 2 || dz >= 7 || py <= y0 + 0.25 || py >= y1 - 0.25 || dx <= 0.25 || dx >= len - 0.25;
        if (!shell) continue;
        const c = paintVoxel(dx, py, dz, cut);
        if (c !== null) pb.point(px, py, dz, c);
      }
    }
  }

  // Steam smokestack and billowing puffs (clipped to bounds).
  if (kind === 0 && head) {
    const stackX = cx0 + len - 1.1;
    if (stackX >= minX && stackX < maxX - 0.2) {
      for (let z = 7; z <= 10; z++) pb.point(stackX, yMid, z, z === 10 ? C.crane : C.ink);
      if (active) {
        for (let i = 0; i < 4; i++) {
          const p = (time * 0.4 + i / 4) % 1;
          const sx = stackX - p * 3.8;
          const sz = 11 + Math.round(p * 11);
          const tone = p < 0.55 ? C.white : C.mist;
          for (const [ox, oy, oz] of [[0, 0, 0], [-0.35, 0, 0], [0, 0.3, 0], [-0.2, 0.15, 1]]) {
            if (sx + ox >= minX && sx + ox < maxX - 0.2) pb.point(sx + ox, yMid + oy, sz + oz, tone);
          }
        }
      }
    }
  }
}
