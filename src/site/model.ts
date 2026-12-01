// What the renderer knows about a project. Phase 2's scanner will produce
// this from a real folder; the demo page fakes it.

export interface ModuleMetrics {
  /** Top-level folder name. */
  name: string;
  files: number;
  /** Lines of code. */
  loc: number;
}

export interface ProjectMetrics {
  modules: ModuleMetrics[];
  failingTests: number;
}

/** Floors grow with the square root of the line count, then flatten out. */
export function floorsFor(loc: number): number {
  if (loc <= 0) return 0;
  const f = Math.max(1, Math.round(1.1 * Math.sqrt(loc / 20)));
  return f <= 30 ? f : Math.round(30 + 8 * Math.log2(f / 30));
}

/** Side length of a footprint in world units. Always a multiple of 3 so windows line up. */
export function footprintFor(files: number): number {
  if (files <= 2) return 9;
  if (files <= 6) return 12;
  if (files <= 14) return 15;
  if (files <= 30) return 18;
  return 21;
}
