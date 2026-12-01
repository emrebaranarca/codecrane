// Small deterministic hashes. The same project must always produce the same
// building, so nothing in the renderer uses Math.random.

/** Hash three integers to a float in [0, 1). */
export function hash3(a: number, b: number, c: number): number {
  let h = 2166136261 ^ (a | 0);
  h = Math.imul(h, 16777619) ^ (b | 0);
  h = Math.imul(h, 16777619) ^ (c | 0);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hash a string to a positive 31-bit integer. */
export function strHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return (h >>> 1) | 0;
}
