/** Bytes checked for a NUL before a file is treated as text. */
const BINARY_PROBE = 8192;

/**
 * Count the lines that hold something other than whitespace.
 * Returns -1 when the content looks binary.
 */
export function countLines(buf: Uint8Array): number {
  return readLines(buf);
}

function readLines(buf: Uint8Array, hashes?: Float64Array): number {
  const probe = Math.min(buf.length, BINARY_PROBE);
  for (let i = 0; i < probe; i++) {
    if (buf[i] === 0) return -1;
  }
  const view = hashes && new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let lines = 0;
  let ink = false;
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 10) {
      if (ink) {
        if (hashes && view) hashes[lines] = lineHash(view, buf, start, i);
        lines++;
      }
      start = i + 1;
      ink = false;
    } else if (!ink && b !== 32 && b !== 9 && b !== 13) {
      ink = true;
    }
  }
  if (!ink) return lines;
  if (hashes && view) hashes[lines] = lineHash(view, buf, start, buf.length);
  return lines + 1;
}

// Combine two 32-bit rolling hashes into one exactly representable 53-bit integer.
function lineHash(view: DataView, buf: Uint8Array, start: number, end: number): number {
  if (buf[end - 1] === 13) end--;
  let low = 0x811c9dc5;
  let high = 0x9e3779b9 ^ (end - start);
  let i = start;
  for (; i + 4 <= end; i += 4) {
    const word = view.getUint32(i, true);
    low = Math.imul(low ^ word, 0x01000193);
    high = Math.imul(high ^ ((word << 13) | (word >>> 19)), 0x85ebca77);
  }
  for (; i < end; i++) {
    const byte = buf[i];
    low = Math.imul(low ^ byte, 0x01000193);
    high = Math.imul(high ^ byte, 0x85ebca77);
  }
  return (high & 0x1fffff) * 0x100000000 + (low >>> 0);
}

/** Eight bytes per nonblank line. No source text survives the scan. */
export function fingerprintLines(buf: Uint8Array): Float64Array {
  // A counted line needs at least one ink byte and, except at EOF, a newline.
  const hashes = new Float64Array(Math.ceil(buf.length / 2));
  return hashes.slice(0, Math.max(0, readLines(buf, hashes)));
}

/** Multiset symmetric difference. Replacements count twice and reordering counts zero. */
export function changedLines(before: Float64Array, after: Float64Array): number {
  if (before.length === after.length && before.every((hash, i) => hash === after[i])) return 0;
  before.sort();
  after.sort();
  let i = 0;
  let j = 0;
  let shared = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      shared++;
      i++;
      j++;
    } else if (before[i] < after[j]) i++;
    else j++;
  }
  return before.length + after.length - 2 * shared;
}
