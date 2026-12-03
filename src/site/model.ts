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

const START = 5_000;
const COMPOUND = 30_000;
const DISTRICT = 250_000;
const FULL = 1_000_000;

/** Continuous growth through yard (0–1), compound (1–2) and district (2–3). */
export function settlementScale(lines: number, files: number): number {
  if (lines <= START) return 0;
  const [from, to, tier] = lines < COMPOUND ? [START, COMPOUND, 0]
    : lines < DISTRICT ? [COMPOUND, DISTRICT, 1] : [DISTRICT, FULL, 2];
  const progress = Math.min(1, Math.log(lines / from) / Math.log(to / from));
  // File density fills lots a little sooner without moving the line-count thresholds.
  const density = Math.min(1, Math.max(0, files * 150 / lines));
  return tier + progress + 0.6 * density * progress * (1 - progress);
}

/** Finished counts are rounded down so unused lots remain landscaped until construction starts. */
export function annexCount(scale: number, capacity: number): number {
  const count = scale <= 1 ? 7 * scale : scale <= 2 ? 7 + (scale - 1) * 6 : 13 + (scale - 2) * 12;
  return Math.min(capacity, count);
}
