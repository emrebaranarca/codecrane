// The frame loop and canvas plumbing shared by the demo and the live page.

import type { Site } from '../site/site';

/** Redraw interval in milliseconds: while building, while an agent is at work, and while nothing is happening. */
const FRAME_BUSY = 70;
const FRAME_ACTIVE = 110;
const FRAME_IDLE = 400;

/** Draw a frame into a canvas, scaled by whole pixels to fit its parent's content box. */
export function blit(canvas: HTMLCanvasElement, frame: ImageData, box = contentSize(canvas)): void {
  if (canvas.width !== frame.width || canvas.height !== frame.height) {
    canvas.width = frame.width;
    canvas.height = frame.height;
  }
  canvas.getContext('2d')?.putImageData(frame, 0, 0);
  if (!box) return;
  const fit = Math.min(box.width / frame.width, box.height / frame.height);
  // Whole device pixels keep the art crisp, so a 2x screen can also use 1.5x, 2.5x and so on.
  const scale = fit * box.dpr >= 1 ? Math.floor(fit * box.dpr) / box.dpr : fit;
  canvas.style.width = `${frame.width * scale}px`;
  canvas.style.height = `${frame.height * scale}px`;
}

export function contentSize(canvas: HTMLCanvasElement) {
  const box = canvas.parentElement;
  if (box === null) return null;
  const style = getComputedStyle(box);
  return {
    width: box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    height: box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
    dpr: window.devicePixelRatio || 1,
  };
}

export interface LoopOptions {
  /** The site to drive. Read every tick, so it may be swapped out. */
  site(): Site;
  /** Runs once per animation tick, before the site is stepped. */
  onTick?(now: number): void;
  /** Runs for each frame that is actually drawn. */
  onFrame(frame: ImageData, site: Site): void;
  trackCamera?: boolean;
}

/**
 * Step the site on every animation tick, but draw only as often as needed:
 * often while something moves, rarely while idle, never while hidden.
 */
export function startLoop(opts: LoopOptions): void {
  let last = performance.now();
  let lastDraw = -Infinity;
  const tick = (now: number): void => {
    // A hidden or throttled tab ticks rarely; let it catch up in big steps.
    const dt = Math.min(0.5, (now - last) / 1000);
    last = now;
    opts.onTick?.(now);
    const site = opts.site();
    site.update(dt);
    const interval = site.busy ? FRAME_BUSY : site.agentActive ? FRAME_ACTIVE : FRAME_IDLE;
    if (!document.hidden && now - lastDraw >= interval) {
      lastDraw = now;
      opts.onFrame(site.render(undefined, opts.trackCamera), site);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
