/**
 * A crack pixel's key. `u` is counted from the middle of the face, so a crack
 * stays put on a wall whose floors are not all the same width.
 */
export const crackKey = (face: number, u: number, z: number): number =>
  face * 1_000_000 + (u + 500) * 1000 + z;
