// A project's fingerprint: the choices that make its building its own.
//
// Everything here follows from one seed, so a project always gets the same
// building, and two projects of the same size and shape still look different.

import { hash3 } from '../engine/hash';

export { K } from './catalog';
import { K } from './catalog';

export interface Traits {
  seed: number;
  /** An index from 0 to count - 1, always the same for the same key. */
  pick(key: number, count: number): number;
  /** True with probability p, always the same for the same key. */
  chance(key: number, p: number): boolean;
  /** A number from 0 up to 1, always the same for the same key and slot. */
  unit(key: number, slot?: number): number;
}

/**
 * The choices for a seed. `fixed` holds choices already made by name (by an
 * agent, through the blueprint): for those, pick returns the given position
 * instead of drawing from the seed.
 */
export function traitsFor(seed: number, fixed: ReadonlyMap<number, number> = new Map()): Traits {
  const unit = (key: number, slot = 0): number => hash3(seed, key, slot);
  return {
    seed,
    unit,
    pick: (key, count) => {
      const chosen = fixed.get(key);
      if (chosen !== undefined && chosen >= 0 && chosen < count) return chosen;
      return Math.min(count - 1, Math.floor(unit(key) * count));
    },
    chance: (key, p) => unit(key) < p,
  };
}

/** One of several lists, rotated, so both the family and the order of its colors vary. */
export function choose<T>(t: Traits, families: readonly (readonly T[])[]): T[] {
  const family = families[t.pick(K.palette, families.length)];
  const shift = t.pick(K.rotate, family.length);
  return family.map((_, i) => family[(i + shift) % family.length]);
}
