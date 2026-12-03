import type { SceneRect } from '../site/site';

export const FADE_BAND = 0.12;

type AlphaFrame = Pick<ImageData, 'width' | 'height' | 'data'>;

/** Fade strength at each edge, based on artwork spanning the cut. */
export function cropFade(crop: SceneRect, { width, height, data }: AlphaFrame) {
  const right = crop.x + crop.width;
  const bottom = crop.y + crop.height;
  return {
    left: strength(crop.x, crop.y, bottom, true),
    right: strength(right, crop.y, bottom, true),
    top: strength(crop.y, crop.x, right, false),
    bottom: strength(bottom, crop.x, right, false),
  };

  function strength(edge: number, start: number, end: number, vertical: boolean): number {
    const limit = vertical ? width : height;
    if (edge <= 0 || edge >= limit - 1e-9) return 0;
    const pixel = Math.floor(edge);
    const reach = 2;
    let coverage = 0;
    const stride = vertical ? 4 : width * 4;
    for (let line = Math.floor(start); line < Math.ceil(end) && coverage < 1; line++) {
      const offset = (vertical ? line * width : line) * 4 + 3;
      if (!data[offset + pixel * stride]) continue;
      let low = pixel;
      let high = pixel + 1;
      while (edge - low < reach && low > 0 && data[offset + (low - 1) * stride]) low--;
      while (high - edge < reach && high < limit && data[offset + high * stride]) high++;
      // Ramp in over two scene pixels, including when a cut crosses an outline.
      const overlap = Math.min(line + 1, end) - Math.max(line, start);
      coverage = Math.max(coverage, Math.min(1, (edge - low) / reach, (high - edge) / reach, overlap));
    }
    return coverage * coverage * (3 - 2 * coverage);
  }
}
