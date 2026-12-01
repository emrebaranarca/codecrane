// Small things that stand around a site: trees, the site office, material
// piles, smoke. Each takes the world cell of its back corner.

import { type Color, type PixelBuffer, SKIP, shade } from '../engine/pixels';
import { hash3 } from '../engine/hash';
import { C, L } from './palette';

const speck = (x: number, y: number, base: Color, hi: Color, k: number) => (u: number, v: number) =>
  hash3(u + x * 5, v + y * 3, k) < 0.18 ? hi : base;

/** A blocky broadleaf tree, 3 x 3 units. */
export function drawTree(pb: PixelBuffer, x: number, y: number): void {
  pb.box(x + 1, y + 1, 0, 1, 1, 3, C.soil, shade(C.soil, L.left), shade(C.soilDark, L.right + 0.2));
  pb.box(
    x,
    y,
    3,
    3,
    3,
    5,
    speck(x, y, C.leaf, C.lime, 1),
    speck(x, y, C.green, C.leaf, 2),
    speck(x, y, C.teal, C.green, 3),
  );
}

/** A pine: two stacked tiers with a pointed tip, 3 x 3 units. */
export function drawPine(pb: PixelBuffer, x: number, y: number): void {
  const dark = shade(C.teal, 0.85);
  pb.box(x + 1, y + 1, 0, 1, 1, 2, C.soil, shade(C.soil, L.left), shade(C.soilDark, L.right + 0.2));
  pb.box(x, y, 2, 3, 3, 4, speck(x, y, C.green, C.leaf, 4), speck(x, y, C.teal, C.green, 5), dark);
  pb.box(x + 1, y + 1, 6, 1, 1, 4, C.green, C.teal, dark);
  pb.point(x + 1, y + 1, 10, C.leaf);
}

/** The site office: a container, 3 x 6 units. */
export function drawHut(pb: PixelBuffer, x: number, y: number, color: Color = C.sky): void {
  const left = shade(color, L.left);
  const right = shade(color, L.right + 0.1);
  pb.box(
    x,
    y,
    0,
    3,
    6,
    6,
    (cx, cy) => (cx === x || cy === y ? shade(C.white, 0.9) : C.white),
    (u, v) => (u >= 2 && u <= 3 && v <= 3 ? C.dusk : v === 5 ? C.white : left),
    (u, v) => {
      if (v === 5) return shade(C.white, 0.8);
      if (u >= 3 && u <= 7 && v >= 2 && v <= 3) return C.sand;
      return right;
    },
  );
}

/** A portable toilet, 2 x 2 units. */
export function drawToilet(pb: PixelBuffer, x: number, y: number): void {
  pb.box(
    x,
    y,
    0,
    2,
    2,
    8,
    C.white,
    (u, v) => (u >= 1 && u <= 2 && v >= 1 && v <= 5 ? shade(C.blue, 0.8) : shade(C.sky, L.left)),
    (_u, v) => (v === 6 ? C.white : shade(C.sky, L.right + 0.1)),
  );
}

/** Bricks, slabs and pipes waiting for the crane, about 5 x 4 units. */
export function drawBricks(pb: PixelBuffer, x: number, y: number): void {
  const brick = (light: number) => (u: number, v: number) =>
    v % 2 === 0 && u % 2 === 0 ? shade(C.red, light) : shade(C.orange, light);
  pb.box(x, y, 0, 2, 2, 4, C.orange, brick(L.left), brick(L.right));
  pb.box(x + 3, y, 0, 2, 3, 2, C.concrete, shade(C.mist, L.left), shade(C.mist, L.right));
  pb.box(x + 3, y, 2, 2, 3, 1, C.white, shade(C.concrete, L.left), shade(C.concrete, L.right));
  pb.box(x, y + 3, 0, 4, 1, 1, shade(C.slate, 1.2), C.slate, C.dusk);
}

/** A stack of timber, about 5 x 3 units. */
export function drawLogs(pb: PixelBuffer, x: number, y: number): void {
  const wood = C.soil;
  const end = (u: number, v: number) =>
    (u + v) % 2 === 0 ? shade(C.dirt, 0.95) : shade(C.dirtDark, 0.9);
  const bark = (_u: number, v: number) => shade(wood, v % 2 === 0 ? 0.6 : 0.72);
  pb.box(x, y, 0, 5, 3, 2, shade(wood, 1.15), end, bark);
  pb.box(x, y + 1, 2, 5, 2, 2, shade(wood, 1.2), end, bark);
}

/** Wooden crates on a pallet, about 5 x 3 units. */
export function drawCrates(pb: PixelBuffer, x: number, y: number): void {
  const crate = (light: number) => (u: number, v: number) =>
    u === 0 || u === 3 || v === 0 || v === 3 || u === v
      ? shade(C.soil, light)
      : shade(C.dirt, light);
  pb.box(x, y, 0, 5, 3, 1, shade(C.soil, 1.1), shade(C.soilDark, 1), shade(C.soilDark, 0.8));
  pb.box(x, y, 1, 2, 2, 4, C.dirt, crate(L.left), crate(L.right));
  pb.box(x + 3, y, 1, 2, 2, 4, C.dirt, crate(L.left), crate(L.right));
  pb.box(x + 3, y, 5, 2, 2, 4, C.dirt, crate(L.left), crate(L.right));
}

/**
 * Smoke rising from (x, y, z). Stateless: every puff's position comes from the
 * clock, so nothing has to be tracked between frames.
 */
export function drawSmoke(
  pb: PixelBuffer,
  x: number,
  y: number,
  z: number,
  time: number,
  strong: boolean,
): void {
  const count = strong ? 5 : 3;
  for (let i = 0; i < count; i++) {
    const p = (time * 0.2 + i / count) % 1;
    const rise = Math.round(p * (strong ? 30 : 18));
    const drift = Math.round(p * p * 4);
    const big = p > 0.3;
    const color = p < 0.55 ? C.white : C.concrete;
    const thin = p > 0.6;
    const puff = (light: number) => (u: number, v: number) =>
      thin && ((u + v + i) & 1) === 0 ? SKIP : shade(color, light);
    const size = big ? 2 : 1;
    pb.box(x - drift, y, z + rise, size, size, big ? 3 : 2, puff(1), puff(0.94), puff(0.84));
  }
}
