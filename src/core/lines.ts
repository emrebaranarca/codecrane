/** Bytes checked for a NUL before a file is treated as text. */
const BINARY_PROBE = 8192;

/**
 * Count the lines that hold something other than whitespace.
 * Returns -1 when the content looks binary.
 */
export function countLines(buf: Uint8Array): number {
  const probe = Math.min(buf.length, BINARY_PROBE);
  for (let i = 0; i < probe; i++) {
    if (buf[i] === 0) return -1;
  }
  let lines = 0;
  let ink = false;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 10) {
      if (ink) lines++;
      ink = false;
    } else if (b !== 32 && b !== 9 && b !== 13) {
      ink = true;
    }
  }
  return ink ? lines + 1 : lines;
}
