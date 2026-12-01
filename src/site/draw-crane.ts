import { type PixelBuffer, SKIP, shade } from '../engine/pixels';
import { C, L } from './palette';

export interface CraneView {
  /** Mast corner. The mast is 2 x 2 units. */
  mx: number;
  my: number;
  /** Height of the top of the mast, in pixels. */
  top: number;
  /** Far end of the jib along y. */
  jibEnd: number;
  trolleyY: number;
  /** Height of the bottom of the load, or of the bare hook. */
  hookZ: number;
  load: boolean;
  blink: boolean;
  /** True while someone is at work: the cab light is on. */
  manned: boolean;
}

/** How far the counter-jib sticks out behind the mast. */
export const COUNTER_JIB = 5;

const lattice = (light: number) => {
  const main = shade(C.crane, light);
  const brace = shade(C.craneDark, light + 0.1);
  return (u: number, v: number): number => {
    if (u === 0 || u === 3) return main;
    return ((v + (u === 1 ? 0 : 2)) & 3) < 2 ? brace : SKIP;
  };
};

/** A tower crane. Its jib runs along the y axis, toward the lower left of the screen. */
export function drawCrane(pb: PixelBuffer, c: CraneView): void {
  const { mx, my, top } = c;
  const jz = top + 3;
  const back = my - COUNTER_JIB;

  // Footing and mast.
  pb.box(mx - 1, my - 1, 0, 4, 4, 2, C.concrete, shade(C.concrete, L.left), shade(C.concrete, L.right));
  pb.left(mx, mx + 2, my + 2, 2, top, lattice(L.left + 0.1));
  pb.right(mx + 2, my, my + 2, 2, top, lattice(L.right + 0.14));

  // Turntable and operator cab.
  pb.box(mx, my, top, 2, 2, 3, C.crane, shade(C.crane, L.left), shade(C.craneDark, 1));
  pb.box(mx + 2, my, top - 5, 1, 2, 5, C.white, shade(C.white, L.left), (u, v) =>
    u >= 1 && u <= 2 && v >= 2 && v <= 3
      ? c.manned
        ? C.sand
        : C.dusk
      : shade(C.white, L.right + 0.12),
  );

  // Jib, with the counter-jib and its ballast behind the mast.
  pb.box(mx + 1, back, jz, 1, c.jibEnd - back, 3, C.crane, shade(C.crane, L.left), (u, v) => {
    if (v !== 1) return shade(C.crane, L.right + 0.2);
    return u % 4 === 0 ? shade(C.craneDark, 1) : SKIP;
  });
  pb.box(mx, back, jz - 4, 2, 3, 4, shade(C.slate, 1.15), C.slate, C.dusk);

  // Apex and the tie bars holding both ends of the jib.
  const peak = jz + 9;
  pb.box(mx + 1, my, jz + 3, 1, 1, 6, C.crane, shade(C.crane, L.left), shade(C.craneDark, 1));
  for (let y = my + 1; y < c.jibEnd - 3; y += 0.5) {
    const t = (y - my - 1) / (c.jibEnd - 4 - my);
    pb.point(mx + 1, y, peak - Math.round(t * 6), C.dusk);
  }
  for (let y = my; y > back + 1; y -= 0.5) {
    const t = (my - y) / (my - back - 1);
    pb.point(mx + 1, y, peak - Math.round(t * 6), C.dusk);
  }
  pb.point(mx + 1, my, peak, c.blink ? C.orange : C.red);
  pb.point(mx + 1, my, peak + 1, c.blink ? C.sand : C.red);

  // Trolley, cable, and hook or load.
  const ty = Math.round(c.trolleyY);
  const hz = Math.round(c.hookZ);
  pb.box(mx + 1, ty, jz - 1, 1, 2, 1, C.dusk, C.dusk, C.ink);
  const cableTo = c.load ? hz + 3 : hz + 1;
  for (let z = cableTo; z < jz - 1; z++) pb.point(mx + 1, ty + 1, z, C.dusk);
  if (c.load) {
    pb.box(mx, ty, hz, 2, 2, 3, C.white, shade(C.concrete, L.left), shade(C.mist, L.right + 0.2));
  } else {
    pb.point(mx + 1, ty + 1, hz, C.ink);
  }
}
