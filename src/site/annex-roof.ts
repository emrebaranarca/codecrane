import { type Color, type Paint, PixelBuffer, SKIP, shade } from '../engine/pixels';
import type { Archetype, MassView } from './archetype';
import { L } from './palette';
import { pyramid } from './shapes';
import { K } from './traits';

export const ANNEX_ROOF_HEIGHT = 16;

/** Try the wing roof in its lot before drawing it into the scene. */
class RoofPlan extends PixelBuffer {
  private draws: ((pb: PixelBuffer) => void)[] = [];
  private colors = new Map<Color, number>();
  private cover = 0;
  private fits = true;

  constructor(private m: MassView, private z: number) {
    super(1, 1);
  }

  private record(x0: number, x1: number, y0: number, y1: number, z: number, draw: (pb: PixelBuffer) => void): void {
    const { x, y, w, d } = this.m;
    if (x0 < x - 1 || x1 > x + w + 1 || y0 < y - 1 || y1 > y + d + 1 || z > this.z + ANNEX_ROOF_HEIGHT) {
      this.fits = false;
    } else {
      this.draws.push(draw);
    }
  }

  override top(x0: number, x1: number, y0: number, y1: number, z: number, paint: Paint): void {
    if (x1 <= x0 || y1 <= y0) return;
    this.fits &&= [x0, x1, y0, y1].every(Number.isInteger);
    const area = (x1 - x0) * (y1 - y0);
    const c = typeof paint === 'number' ? paint : paint(Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2));
    if (c !== SKIP) {
      this.cover += area;
      this.colors.set(c, (this.colors.get(c) ?? 0) + area);
    }
    this.record(x0, x1, y0, y1, z, (pb) => pb.top(x0, x1, y0, y1, z, paint));
  }

  override left(x0: number, x1: number, y: number, z0: number, z1: number, paint: Paint): void {
    if (x1 <= x0 || z1 <= z0) return;
    this.fits &&= [x0, x1, y].every(Number.isInteger);
    this.record(x0, x1, y, y, z1, (pb) => pb.left(x0, x1, y, z0, z1, paint));
  }

  override right(x: number, y0: number, y1: number, z0: number, z1: number, paint: Paint): void {
    if (y1 <= y0 || z1 <= z0) return;
    this.fits &&= [x, y0, y1].every(Number.isInteger);
    this.record(x, x, y0, y1, z1, (pb) => pb.right(x, y0, y1, z0, z1, paint));
  }

  override point(x: number, y: number, z: number, color: Color): void {
    if (color !== SKIP) this.record(x, x, y, y, z, (pb) => pb.point(x, y, z, color));
  }

  finish(pb: PixelBuffer): void {
    const { x, y, w, d, wall, traits, seed } = this.m;
    if (this.fits && this.cover >= w * d / 2) {
      // An opaque deck backs roofs with open glass or an inset round top.
      pb.top(x, x + w, y, y + d, this.z, shade(wall, 0.93));
      for (const draw of this.draws) draw(pb);
      return;
    }
    let material = shade(wall, 1.25);
    let largest = 0;
    for (const [color, area] of this.colors) {
      if (area <= largest) continue;
      largest = area;
      material = color;
    }
    if (traits.unit(K.wingRoof, seed) < 0.7) pyramid(pb, x, y, this.z, w, d, material, 2);
    else pb.box(x, y, this.z, w, d, 2, material, shade(material, L.left), shade(material, L.right));
  }
}

export function drawAnnexRoof(pb: PixelBuffer, arch: Archetype, m: MassView, z: number): void {
  if (arch.annex?.roof) {
    arch.annex.roof(pb, m, z);
    return;
  }
  const plan = new RoofPlan(m, z);
  arch.roof(plan, m, z);
  plan.finish(pb);
}
