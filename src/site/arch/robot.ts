import { type Color, type PixelBuffer, SKIP, hex, shade } from '../../engine/pixels';
import { type Archetype, FH, type Footing, type MassView } from '../archetype';
import { CATALOG, inOrder } from '../catalog';
import { drawGround, grass } from '../draw-ground';
import { drawCrates, drawHut, drawSmoke, drawSurroundings, drawTree } from '../draw-props';
import { C, L } from '../palette';
import { turned } from '../shapes';
import { K, type Traits } from '../traits';

const coats = (...colors: string[]): Color[] => colors.map(hex);

const PALETTES = inOrder(CATALOG.robot.palette)({
  classic: coats('#3f78c8', '#d94848', '#e6eaf0', '#5c708a', '#e8b838'),
  retro: coats('#58b89e', '#efe4c8', '#e67854', '#7fa886', '#e2b84c'),
  industrial: coats('#eab838', '#56687a', '#d86838', '#9eb0be', '#3e4a58'),
  stealth: coats('#2f3d6e', '#3a4458', '#6e58b8', '#5a6e88', '#4888c8'),
  arctic: coats('#e8eef4', '#68b4e8', '#a4bccb', '#2f7c88', '#c8d4de'),
  crimson: coats('#c83e4c', '#3c4454', '#e8b444', '#e47c74', '#6c7c8e'),
  forest: coats('#489c64', '#d8c494', '#2e7874', '#7a5c44', '#98d85c'),
  cosmic: coats('#6c48b0', '#e8c448', '#344488', '#c84878', '#94a8d0'),
});

const EYE_COLORS = inOrder(CATALOG.robot.eyes)({
  cyan: C.cyan,
  amber: C.sand,
  green: C.lime,
  red: hex('#ff5268'),
  pink: hex('#ff82c8'),
  white: C.white,
});

const HEAD_SHAPES = inOrder(CATALOG.robot.head)({
  box: 0,
  dome: 1,
  visor: 2,
  horned: 3,
});

const YARDS: [Color, Color][] = [
  [hex('#46505e'), hex('#3d4653')],
  [hex('#b8c2c8'), hex('#aab5bc')],
  [hex('#ccb488'), hex('#bfa678')],
];

const eyeOf = (t: Traits): Color => EYE_COLORS[t.pick(K.accent, EYE_COLORS.length)];
const headOf = (t: Traits): number => HEAD_SHAPES[t.pick(K.roof, HEAD_SHAPES.length)];
const familyOf = (t: Traits): Color[] => PALETTES[t.pick(K.palette, PALETTES.length)];

/** Leg floor count and single-leg unit width for the robot body. */
function legSpec(m: Footing): { floors: number; legFloors: number; legW: number } {
  const floors = Math.max(1, Math.round(m.target));
  const legFloors = floors >= 4 ? 2 : floors >= 2 ? 1 : 0;
  const legW = Math.max(1, Math.floor((m.w - 2) / 2));
  return { floors, legFloors, legW };
}

/** Paint for the torso's framed chest panel of running lights and gauges. */
function chestPaint(m: MassView, u: number, zAbs: number, px0: number, px1: number, z0: number, z1: number): Color {
  if (u === px0 || u === px1 - 1 || zAbs === z0 || zAbs === z1 - 1) return C.mist;
  if (u === px0 + 1 || u === px1 - 2 || zAbs === z0 + 1 || zAbs === z1 - 2) return C.ink;
  const eye = eyeOf(m.traits);
  const innerW = px1 - px0 - 4;
  const innerH = z1 - z0 - 4;
  const iu = u - (px0 + 2);
  const iv = zAbs - (z0 + 2);
  if (innerW <= 0 || innerH <= 0) return m.active ? eye : C.dusk;

  // Compact 1-floor chest strip: running status LEDs.
  if (innerH <= 2) {
    if (iu % 2 === 1) return C.ink;
    const idx = iu >> 1;
    if (!m.active) return idx === 0 ? shade(eye, 0.55) : C.dusk;
    const step = (idx + Math.floor(m.time * 7)) % 3;
    return step === 0 ? eye : step === 1 ? C.sand : C.lime;
  }

  // Top rows: running status LEDs.
  if (iv >= innerH - 2) {
    if (iv === innerH - 2) return C.ink;
    if (iu % 2 === 1) return C.ink;
    const idx = iu >> 1;
    if (!m.active) return idx === 0 && m.blink ? shade(eye, 0.5) : C.dusk;
    const step = (idx + Math.floor(m.time * 7)) % 4;
    return step === 0 ? eye : step === 1 ? C.sand : step === 2 ? C.lime : C.dusk;
  }

  // Lower screen: reactor core, waveform, or dial gauge + equalizer bars.
  const style = m.traits.pick(K.window, 3);
  const gaugeH = innerH - 2;
  if (style === 1) {
    const cx = Math.floor(innerW / 2);
    const cy = Math.floor(gaugeH / 2);
    const dist = Math.abs(iu - cx) + Math.abs(iv - cy);
    if (dist <= 1) return m.active ? (dist === 0 ? C.white : eye) : shade(eye, 0.45);
    if (iu % 2 === 0 && iv <= (m.active ? Math.floor(m.time * 6 + iu) % Math.max(2, gaugeH) : 0)) return shade(eye, 0.85);
    return C.ink;
  }
  if (style === 2) {
    const wave = Math.floor(Math.sin((iu + (m.active ? m.time * 9 : 0)) * 0.9) * (gaugeH * 0.35) + gaugeH / 2);
    return Math.abs(iv - wave) <= 0 ? (m.active ? C.lime : C.teal) : C.ink;
  }
  if (innerW >= 6 && iu <= 2 && iv <= 2) {
    const needle = m.active ? Math.floor(m.time * 4) % 3 : 0;
    if (iu === 1 && iv === 1) return C.ink;
    if (iv === 2 && iu === needle) return C.red;
    return C.white;
  }
  const barStart = innerW >= 6 ? 4 : 0;
  if (iu >= barStart && iu % 2 === 0) {
    const level = m.active ? 1 + ((iu + Math.floor(m.time * 5)) % Math.max(2, gaugeH)) : 1;
    if (iv < level) return iv >= gaugeH - 1 ? C.orange : iv >= 1 ? C.sand : C.lime;
  }
  return C.ink;
}

/** Rounded outer shoulder cap drawn in 0.25-unit steps so it bulges beyond the arm. */
function drawShoulderCap(pb: PixelBuffer, ax: number, ay: number, armW: number, z0: number, h: number, side: -1 | 1, color: Color): void {
  const edgeX = side === -1 ? ax : ax + armW;
  for (let dz = 0; dz < h; dz++) {
    const bulge = Math.sin(((dz + 0.5) / h) * Math.PI) * 0.65;
    for (let dx = 0; dx <= bulge; dx += 0.25) {
      for (let dy = 0.25; dy < armW; dy += 0.25) {
        const lit = dy > armW * 0.65 ? L.left : side === 1 ? L.right : L.left * 0.9;
        pb.point(edgeX + side * dx, ay + dy, z0 + dz, shade(color, lit));
      }
    }
  }
  for (let dx = 0.25; dx < armW; dx += 0.25) {
    for (let dy = 0.25; dy < armW; dy += 0.25) {
      pb.point(ax + dx, ay + dy, z0 + h, shade(color, 1.08));
    }
  }
}

/** Big whole-unit arms at the front of the torso; viewer's left arm waves when active. */
function drawArms(pb: PixelBuffer, m: MassView, zTop: number): void {
  const { floors, legFloors } = legSpec(m);
  const inset = m.x;
  const armW = Math.max(2, Math.min(4, inset));
  const ay = m.y + m.d - armW;
  const zShoulderTop = zTop - 1;
  const zHandBot = floors === 1 ? 1 : Math.max(2, legFloors * FH - 2);
  const totalH = Math.max(6, zShoulderTop - zHandBot);
  const shoulderH = Math.min(5, Math.max(2, Math.floor(totalH * 0.24)));
  const clawH = totalH >= 12 ? 3 : 2;
  const zShoulderBot = zShoulderTop - shoulderH;
  const zWristTop = zHandBot + clawH + 1;
  const shaftH = Math.max(1, zShoulderBot - zWristTop);
  const colors = familyOf(m.traits);
  const pauldron = colors[1];
  const clawCol = C.mist;

  const drawHangingArm = (ax: number, side: -1 | 1): void => {
    const gapU = side === -1 ? 2 * armW - 1 : 0;
    const armL = (u: number): Color => (u === gapU ? C.ink : shade(m.wall, L.left));
    const armR = shade(m.wall, L.right);
    pb.box(ax, ay, zShoulderBot, armW, armW, shoulderH, shade(pauldron, 1.06), (u) => (u === gapU ? C.ink : shade(pauldron, L.left)), shade(pauldron, L.right));
    drawShoulderCap(pb, ax, ay, armW, zShoulderBot, shoulderH, side, pauldron);
    pb.box(ax, ay, zWristTop, armW, armW, shaftH, m.wall, armL, armR);
    if (shaftH >= 5) {
      const zElbow = zWristTop + Math.floor((shaftH - 2) / 2);
      pb.box(ax, ay, zElbow, armW, armW, 2, C.dusk, (u) => (u === gapU ? C.ink : C.dusk), shade(C.dusk, 0.8));
    }
    pb.box(ax, ay, zHandBot + clawH, armW, armW, 1, C.slate, (u) => (u === gapU ? C.ink : shade(C.slate, L.left)), shade(C.slate, L.right));
    pb.box(ax, ay, zHandBot, armW, 1, clawH, clawCol, (u) => (u === gapU ? C.ink : shade(clawCol, L.left)), shade(clawCol, L.right));
    pb.box(ax, ay + armW - 1, zHandBot, armW, 1, clawH, clawCol, (u) => (u === gapU ? C.ink : shade(clawCol, L.left)), shade(clawCol, L.right));
  };

  // Viewer's right arm (+x side) hangs beside the torso.
  drawHangingArm(m.x + m.w, 1);

  // Viewer's left arm (-x side): hangs when idle, waves overhead when active.
  const lx = m.x - armW;
  if (!m.active) {
    drawHangingArm(lx, -1);
    return;
  }

  const gapU = 2 * armW - 1;
  pb.box(lx, ay, zShoulderBot, armW, armW, shoulderH, shade(pauldron, 1.06), (u) => (u === gapU ? C.ink : shade(pauldron, L.left)), shade(pauldron, L.right));
  drawShoulderCap(pb, lx, ay, armW, zShoulderBot, shoulderH, -1, pauldron);

  const wave = Math.sin(m.time * 5.5);
  const sx = lx + armW / 2;
  const sy = ay + armW / 2;
  const sz = zShoulderTop - 2;
  const ex = Math.max(-0.5, lx - 1.2);
  const ey = sy;
  const ez = zTop + 1;
  const hx = Math.max(-2.4, ex - 0.5 + wave * 1.4);
  const hy = sy - wave * 0.35;
  const hz = zTop + 11 - Math.abs(wave) * 1.5;
  const half = armW / 2;

  const stampSegment = (ax: number, ay0: number, az: number, bx: number, by: number, bz: number, isForearm: boolean): void => {
    const steps = Math.max(8, Math.ceil(Math.hypot(bx - ax, by - ay0) * 6 + Math.abs(bz - az) * 2));
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const px = ax + (bx - ax) * k;
      const py = ay0 + (by - ay0) * k;
      const pz = az + (bz - az) * k;
      const base = isForearm && i < 3 ? C.dusk : m.wall;
      for (let dx = -half + 0.125; dx <= half - 0.125; dx += 0.25) {
        for (let dy = -half + 0.125; dy <= half - 0.125; dy += 0.25) {
          for (let dz = -1; dz <= 1; dz++) {
            const lit = dz === 1 ? 1.05 : dy > dx ? L.left : L.right;
            pb.point(px + dx, py + dy, pz + dz, shade(base, lit));
          }
        }
      }
    }
  };

  stampSegment(sx, sy, sz, ex, ey, ez, false);
  stampSegment(ex, ey, ez, hx, hy, hz, true);

  // Open waving pincer claw at the end of the forearm.
  for (let dx = -half + 0.25; dx <= half - 0.25; dx += 0.25) {
    for (let dy = -half + 0.25; dy <= half - 0.25; dy += 0.25) {
      pb.point(hx + dx, hy + dy, hz + 1, shade(C.slate, L.left));
    }
  }
  for (const jaw of [-half + 0.25, half - 0.25]) {
    for (let dz = 2; dz <= 4; dz++) {
      for (let dx = -0.35; dx <= 0.35; dx += 0.25) {
        pb.point(hx + dx, hy + jaw, hz + dz, shade(clawCol, L.left));
      }
    }
  }
}

/** Big robot head with two large rounded eyes, mouth, and antenna. */
function drawHead(pb: PixelBuffer, m: MassView, z: number): void {
  const t = m.traits;
  const eyeColor = eyeOf(t);
  const shape = headOf(t);
  const hw = m.w >= 7 ? m.w - 2 : m.w;
  const hd = m.d >= 7 ? m.d - 2 : m.d;
  const hx = m.x + Math.floor((m.w - hw) / 2);
  const hy = m.y + Math.floor((m.d - hd) / 2);
  const hh = Math.max(14, Math.min(22, hw * 2));

  // Solid whole-unit neck with zero gap.
  const nw = Math.max(3, hw - 2);
  const nd = Math.max(3, hd - 2);
  pb.box(m.x + Math.floor((m.w - nw) / 2), m.y + Math.floor((m.d - nd) / 2), z, nw, nd, 2, C.dusk, shade(C.slate, L.left), shade(C.slate, L.right));

  const hz = z + 2;
  const faceW = 2 * hw;
  const gap = faceW >= 16 ? 4 : 2;
  const margin = faceW >= 14 ? 2 : 1;
  const eyeW = Math.floor((faceW - 2 * margin - gap) / 2);
  const lx0 = margin;
  const rx0 = faceW - margin - eyeW;
  const ey0 = Math.max(5, Math.floor(hh * 0.38));
  const eyeH = Math.max(5, Math.min(8, Math.floor(hh * 0.36)));
  const ey1 = ey0 + eyeH;
  const midV = ey0 + Math.floor(eyeH * 0.45);
  const blinking = m.active && (m.time * 0.85) % 3.4 < 0.16;
  const look = m.active ? Math.round(Math.sin(m.time * 1.8)) : 0;
  const mu0 = lx0 + 1;
  const mu1 = rx0 + eyeW - 1;

  const isRoundedEye = (u: number, v: number, ex0: number): boolean => {
    const du = u - ex0;
    const dv = v - ey0;
    if (du < 0 || du >= eyeW || dv < 0 || dv >= eyeH) return false;
    const cornerX = du === 0 || du === eyeW - 1;
    const cornerY = dv === 0 || dv === eyeH - 1;
    if (cornerX && cornerY) return false;
    if (eyeW >= 7 && (du <= 1 || du >= eyeW - 2) && cornerY && (du === 0 || du === eyeW - 1)) return false;
    return true;
  };

  const facePaint = (u: number, v: number): Color => {
    const base = shade(m.wall, L.left);
    const inLeft = isRoundedEye(u, v, lx0);
    const inRight = isRoundedEye(u, v, rx0);
    if (shape === 2 && v >= ey0 - 1 && v <= ey1 && !inLeft && !inRight) return C.ink;

    if (inLeft || inRight) {
      const ex0 = inLeft ? lx0 : rx0;
      const du = u - ex0;
      const dv = v - ey0;
      if (!m.active) {
        if (v > midV) return shade(m.wall, L.left * 0.86);
        if (v === midV) return C.ink;
        if (v === midV - 1 || (eyeH >= 7 && v === midV - 2)) return shade(eyeColor, 0.72);
        return C.ink;
      }
      if (blinking) return v === midV ? C.ink : shade(m.wall, L.left * 0.86);
      const border = !isRoundedEye(u - 1, v, ex0) || !isRoundedEye(u + 1, v, ex0) || !isRoundedEye(u, v - 1, ex0) || !isRoundedEye(u, v + 1, ex0);
      if (border) return C.ink;
      const pu = ex0 + Math.max(1, Math.min(eyeW - 2, Math.floor(eyeW / 2) + look));
      if (Math.abs(u - pu) <= (eyeW >= 7 ? 1 : 0) && (v === midV || v === midV - 1)) return C.ink;
      if (du >= 1 && u === pu - 1 && v === midV) return C.white;
      return dv >= eyeH - 2 ? shade(eyeColor, 1.2) : eyeColor;
    }

    // Simple mouth below the eyes.
    if (v >= 2 && v <= 3 && u >= mu0 && u < mu1) {
      if (u === mu0 || u === mu1 - 1) return C.ink;
      if (!m.active) return v === 2 ? C.dusk : base;
      return v === 2 && (u + Math.floor(m.time * 8)) % 2 === 0 ? eyeColor : C.ink;
    }

    if (shape === 3 && v >= hh - 3 && Math.abs(u - faceW / 2) < 2) return C.crane;
    if (u === 0 || u === faceW - 1 || v === 0 || v === hh - 1) return shade(m.wall, L.left * 0.84);
    return base;
  };

  const sidePaint = (u: number, v: number): Color => {
    if (shape === 2 && v >= ey0 - 1 && v <= ey1 && u < hd) return C.ink;
    if (u === 0 || u === 2 * hd - 1 || v === 0 || v === hh - 1) return shade(m.wall, L.right * 0.84);
    return shade(m.wall, L.right);
  };

  const bodyH = shape === 1 ? hh - 3 : hh;
  pb.box(hx, hy, hz, hw, hd, bodyH, shade(m.wall, 1.04), facePaint, sidePaint);

  if (shape === 1) {
    for (let k = 0; k < 3; k++) {
      const ins = k + 1;
      if (hw - 2 * ins >= 1 && hd - 2 * ins >= 1) {
        pb.box(hx + ins, hy + ins, hz + bodyH + k, hw - 2 * ins, hd - 2 * ins, 1, shade(m.wall, 1.06 + k * 0.03), shade(m.wall, L.left), shade(m.wall, L.right));
      }
    }
  } else if (shape === 2) {
    for (let dx = 0; dx <= hw; dx += 0.25) {
      for (let dy = 0; dy <= 0.5; dy += 0.25) {
        pb.point(hx + dx, hy + hd + dy, hz + ey1 + 1, shade(C.slate, L.left));
      }
    }
  } else if (shape === 3) {
    for (let k = 0; k < 5; k++) {
      for (let dy = -0.5; dy <= 0.5; dy += 0.25) {
        pb.point(hx - 0.25 - k * 0.15, hy + hd / 2 + dy, hz + hh - 2 + k, C.crane);
        pb.point(hx + hw + 0.25 + k * 0.15, hy + hd / 2 + dy, hz + hh - 2 + k, C.craneDark);
      }
    }
  } else {
    for (let dy = -0.75; dy <= 0.75; dy += 0.25) {
      for (let dz = 0; dz < 4; dz++) {
        pb.point(hx - 0.25, hy + hd / 2 + dy, hz + ey0 + dz, shade(C.mist, L.left));
        pb.point(hx + hw + 0.25, hy + hd / 2 + dy, hz + ey0 + dz, shade(C.mist, L.right));
      }
    }
  }

  // Antenna on top of the head.
  const ax = hx + hw / 2;
  const ay = hy + hd / 2;
  const az = hz + hh;
  const ant = t.pick(K.stack, 3);
  const tip = m.active ? (m.blink ? C.white : eyeColor) : C.dusk;
  if (ant === 1) {
    for (let k = 0; k < 5; k++) {
      pb.point(ax - 0.25 - k * 0.25, ay, az + k, C.mist);
      pb.point(ax + 0.25 + k * 0.25, ay, az + k, C.mist);
    }
    pb.point(ax - 1.5, ay, az + 5, tip);
    pb.point(ax + 1.5, ay, az + 5, tip);
  } else if (ant === 2) {
    for (let k = 0; k < 4; k++) pb.point(ax, ay, az + k, C.slate);
    const spin = m.active ? m.time * 2 : 0.4;
    for (let dx = -0.75; dx <= 0.75; dx += 0.25) {
      for (let dy = -0.75; dy <= 0.75; dy += 0.25) {
        pb.point(ax + dx + Math.cos(spin) * 0.25, ay + dy + Math.sin(spin) * 0.25, az + 4, C.white);
      }
    }
    pb.point(ax, ay, az + 5, tip);
  } else {
    for (let k = 0; k < 5; k++) pb.point(ax, ay, az + k, k === 2 ? C.crane : C.mist);
    for (let dx = -0.25; dx <= 0.25; dx += 0.25) {
      for (let dy = -0.25; dy <= 0.25; dy += 0.25) {
        pb.point(ax + dx, ay + dy, az + 5, tip);
        pb.point(ax + dx, ay + dy, az + 6, tip);
      }
    }
  }
}

const WINGS = ['charger', 'toolshed', 'minibot'] as const;
const wingKind = (m: MassView): (typeof WINGS)[number] =>
  WINGS[(m.slot + m.traits.pick(K.wingRoof, WINGS.length)) % WINGS.length];

/** A chunky whole-unit companion robot standing on the mini-bot workshop roof. */
function drawMiniBot(pb: PixelBuffer, m: MassView, z: number): void {
  const cx = m.x + Math.floor(m.w / 2);
  const cy = m.y + Math.floor(m.d / 2);
  const eye = eyeOf(m.traits);
  const lift = m.active && Math.sin(m.time * 4) > 0 ? 2 : 0;

  // Feet & legs (two distinct legs with a 2-unit gap).
  pb.box(cx - 2, cy - 1, z, 1, 3, 1, C.dusk, C.ink, C.ink);
  pb.box(cx + 1, cy - 1, z, 1, 3, 1, C.dusk, C.ink, C.ink);
  pb.box(cx - 2, cy - 1, z + 1, 1, 2, 3, C.slate, shade(C.slate, L.left), shade(C.slate, L.right));
  pb.box(cx + 1, cy - 1, z + 1, 1, 2, 3, C.slate, shade(C.slate, L.left), shade(C.slate, L.right));

  // Torso (4 x 2 x 5 whole units) with chest core.
  pb.box(
    cx - 2,
    cy - 1,
    z + 4,
    4,
    2,
    5,
    m.wall,
    (u, v) => (u >= 2 && u <= 5 && v >= 1 && v <= 3 ? (u === 2 || u === 5 || v === 1 || v === 3 ? C.ink : m.active ? eye : C.dusk) : shade(m.wall, L.left)),
    shade(m.wall, L.right),
  );

  // Arms (1 x 2 x 4 whole units on each side).
  pb.box(cx - 3, cy - 1, z + 4 + lift, 1, 2, 4, shade(m.wall, 0.95), shade(m.wall, L.left), shade(m.wall, L.right));
  pb.box(cx + 2, cy - 1, z + 4, 1, 2, 4, shade(m.wall, 0.95), shade(m.wall, L.left), shade(m.wall, L.right));

  // Head (2 x 2 x 4 whole units) with two glowing eyes.
  pb.box(
    cx - 1,
    cy - 1,
    z + 9,
    2,
    2,
    4,
    m.wall,
    (u, v) => (v === 2 && (u === 0 || u === 3) ? (m.active ? eye : C.dusk) : v === 0 && (u === 1 || u === 2) ? C.ink : shade(m.wall, L.left)),
    shade(m.wall, L.right),
  );
  pb.point(cx, cy, z + 13, C.mist);
  pb.point(cx, cy, z + 14, m.active ? C.crane : C.dusk);
}

/** Giant robot: feet and legs at the bottom, torso with chest gauges, big head with glowing eyes, and workshop wings. */
export const robot: Archetype = {
  id: 'robot',
  scaffoldAtBase: true,
  label: 'Giant robot',
  palettes: PALETTES,
  cap: [5, 1],
  clearance: () => 46,

  inset(m) {
    return m.slot === 0 ? Math.max(2, Math.floor(m.w / 5)) : 0;
  },

  facade(m, floor, face) {
    const light = face === 0 ? L.left : L.right;
    const base = shade(m.wall, light);
    const seam = shade(m.wall, light * 0.82);
    const width = 2 * (face === 0 ? m.w : m.d);

    if (m.slot === 0) {
      const { floors, legFloors, legW } = legSpec(m);
      const isLeg = floors === 1 ? false : floor < legFloors;
      const gap0 = legW * 2;
      const gap1 = (m.w - legW) * 2;
      const trim = m.traits.pick(K.trim, 3);
      const zTorso0 = floors === 1 ? 4 : legFloors * FH;
      const zTorso1 = floors * FH;
      const torsoH = zTorso1 - zTorso0;
      const panelH = floors === 1 ? 3 : Math.min(14, torsoH - 4);
      const zPanel0 = floors === 1 ? 4 : zTorso0 + Math.floor((torsoH - panelH) / 2);
      const zPanel1 = zPanel0 + panelH;
      const sideMargin = width >= 20 ? 4 : width >= 14 ? 3 : 2;
      const px0 = sideMargin;
      const px1 = width - sideMargin;

      return (u, v) => {
        const zAbs = floor * FH + v;
        if (face === 0) {
          if (floors === 1 && v <= 2 && u >= gap0 && u < gap1) return SKIP;
          if (isLeg && !(floor === legFloors - 1 && v >= 6) && u >= gap0 && u < gap1) return SKIP;
        }
        if ((floors === 1 && v === 3) || (isLeg && floor === legFloors - 1 && v >= 6)) {
          return u === (width >> 1) || u === (width >> 1) - 1 ? C.crane : shade(C.slate, light);
        }
        if (isLeg) {
          if (floor === 1 && v >= 3 && v <= 5 && u >= 1 && u < width - 1) return shade(C.slate, light);
          return u === 0 || u === width - 1 || v === 0 ? seam : base;
        }
        if (face === 0 && u >= px0 && u < px1 && zAbs >= zPanel0 && zAbs < zPanel1) {
          return chestPaint(m, u, zAbs, px0, px1, zPanel0, zPanel1);
        }
        if (face === 1 && v % 4 === 2 && u >= 2 && u < width - 2) return C.dusk;
        if (trim === 1 && v === 1 && u >= 1 && u < width - 1) return shade(C.crane, light);
        if (trim === 2 && floor === floors - 1 && v >= 5) return shade(C.slate, light);
        return u === 0 || u === width - 1 || v === 0 ? seam : base;
      };
    }

    const kind = wingKind(m);
    const eye = eyeOf(m.traits);
    return (u, v) => {
      if (kind === 'charger') {
        if (u >= 3 && u <= 5 && v >= 2 && v <= 6) {
          if (u === 3 || u === 5 || v === 2 || v === 6) return C.ink;
          const level = m.active ? 3 + (Math.floor(m.time * 3 + m.slot) % 4) : 3;
          return v <= level ? eye : C.dusk;
        }
        if (v === 1 && (u >> 1) % 2 === 0) return shade(C.crane, light);
        return u % 4 === 0 ? seam : base;
      }
      if (kind === 'toolshed') {
        const doorW = Math.min(8, width - 4);
        const d0 = Math.floor((width - doorW) / 2);
        if (face === 0 && u >= d0 && u < d0 + doorW && v <= 5) {
          if (m.active && v <= 2) return shade(C.sand, 0.92);
          return v % 2 === 0 ? shade(C.slate, light) : shade(C.dusk, light);
        }
        return u % 6 === 0 ? seam : base;
      }
      // Mini-bot workshop bay: lit ceiling, shelves, and robot parts inside.
      if (face === 0 && u >= 2 && u < width - 2 && v <= 6) {
        if (v === 6) return m.active ? (u % 4 === 0 ? C.white : C.sand) : C.slate;
        if (u % 8 === 0) return C.dusk;
        if (v === 3) return C.slate;
        const cell = u % 8;
        if (v >= 4 && v <= 5) {
          if (cell >= 2 && cell <= 4) return v === 5 && cell === 3 ? (m.active ? eye : C.dusk) : shade(m.wall, L.left);
          if (cell === 6) return C.crane;
        }
        if (v <= 1) {
          if (cell >= 1 && cell <= 3) return v === 1 ? C.orange : C.slate;
          if (cell >= 5 && cell <= 6) return C.sky;
        }
        return C.ink;
      }
      if (face === 1 && v >= 3 && v <= 5 && u % 6 >= 2 && u % 6 <= 4) return m.active ? shade(C.sand, 0.85) : C.dusk;
      return u === 0 || u === width - 1 || v === 7 ? shade(C.crane, light) : base;
    };
  },

  trim(pb, m, floor, z) {
    if (m.slot !== 0) return;
    const { floors, legFloors, legW } = legSpec(m);
    if (floors === 1 && floor === 0) {
      pb.right(m.x + legW, m.y, m.y + m.d, 0, 3, C.ink);
      pb.top(m.x + legW, m.x + m.w - legW, m.y, m.y + m.d, 3, C.ink);
    } else if (floor < legFloors) {
      const h = floor === legFloors - 1 ? 6 : FH;
      pb.right(m.x + legW, m.y, m.y + m.d, z, z + h, C.ink);
      if (floor === legFloors - 1) pb.top(m.x + legW, m.x + m.w - legW, m.y, m.y + m.d, z + 6, C.ink);
    }
    if (floor === 0) {
      const footH = floors === 1 ? 2 : 3;
      const footW = legW + 1;
      const footD = m.d + 2;
      for (const fx of [m.x - 1, m.x + m.w - legW]) {
        pb.box(
          fx,
          m.y,
          0,
          footW,
          footD,
          footH,
          shade(m.wall, 1.06),
          (_u, v) => (v === 0 ? C.ink : shade(m.wall, L.left)),
          (_u, v) => (v === 0 ? C.ink : shade(m.wall, L.right)),
        );
      }
    }
  },

  roof(pb, m, z) {
    if (m.slot === 0) {
      // The shoulders: without them the body is an open box under the neck.
      pb.top(m.x, m.x + m.w, m.y, m.y + m.d, z, shade(m.wall, 1.04));
      drawHead(pb, m, z);
      drawArms(pb, m, z);
      return;
    }

    const kind = wingKind(m);
    pb.box(m.x, m.y, z, m.w, m.d, 1, shade(C.slate, 1.04), shade(C.slate, L.left), shade(C.slate, L.right));

    if (kind === 'charger') {
      for (const off of [2, Math.max(4, m.w - 3)]) {
        const cx = m.w >= m.d ? m.x + off : m.x + Math.floor(m.w / 2);
        const cy = m.w >= m.d ? m.y + Math.floor(m.d / 2) : m.y + off;
        turned(pb, cx, cy, (k) => ({ r: 1.1, z: z + 1 + k * 4 }), 4, (_a, at) => (Math.floor(at - z) % 2 === 0 ? C.crane : C.dusk));
        pb.point(cx, cy, z + 5, m.active ? eyeOf(m.traits) : C.mist);
      }
      const ax = m.x + Math.floor(m.w / 2);
      const ay = m.y + Math.floor(m.d / 2);
      const tx = m.slot === 1 || m.slot === 3 ? ax : m.x;
      const ty = m.slot === 1 || m.slot === 3 ? m.y : ay;
      for (let i = 0; i <= 12; i++) {
        const k = i / 12;
        const sag = Math.sin(k * Math.PI) * 2;
        pb.point(ax + (tx - ax) * k, ay + (ty - ay) * k, z + 4 + k * 3 - sag, i % 3 === 0 ? C.crane : C.ink);
      }
      return;
    }

    if (kind === 'toolshed') {
      for (let i = 0; i < m.w; i++) {
        const h = 1 + Math.floor((i * 3) / Math.max(1, m.w));
        pb.box(m.x + i, m.y, z + 1, 1, m.d, h, shade(m.wall, 1.02), shade(m.wall, L.left), shade(m.wall, L.right));
      }
      if (m.active) drawSmoke(pb, m.x + 1, m.y + 1, z + 3, m.time, false);
      return;
    }

    drawMiniBot(pb, m, z + 1);
  },

  ground(pb, s, pads) {
    const [a, b] = YARDS[s.traits.pick(K.hut, YARDS.length)];
    drawGround(
      pb,
      s.bounds,
      pads,
      {
        border: grass,
        yard: (x, y) => {
          if ((x === s.bounds.x0 + 3 || y === s.bounds.y0 + 3) && (x + y) % 4 < 2) return C.crane;
          return ((x >> 1) + (y >> 1)) % 2 === 0 ? a : b;
        },
      },
      s.path,
    );
  },

  props(pb, s) {
    drawSurroundings(pb, s, 0.35, drawTree);
    drawHut(pb, s.hut.x, s.hut.y, [C.sky, C.sand, C.white][s.traits.pick(K.snow, 3)]);
    drawCrates(pb, s.pile.x, s.pile.y);
  },
};
