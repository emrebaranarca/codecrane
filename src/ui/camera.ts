// Camera coordinates are scene pixels. The viewport and scale use device pixels.
import type { SceneFocus, SceneRect } from '../site/site';

export interface Viewport {
  width: number;
  height: number;
  dpr: number;
}

interface Shot {
  x: number;
  y: number;
  scale: number;
}

export const CAMERA_TRAVEL = 1800;
const OVERVIEW_HOLD = 4000;
const MANUAL_HOLD = 14000;
const OVERVIEW_INTERVAL = 45000;
const WORK_HOLD = 8000;

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

export function wholeShot(frame: SceneRect, view: Viewport): Shot {
  const fit = Math.min(view.width / frame.width, view.height / frame.height);
  // Below the work scale, rounding down can waste almost half the window. Dense
  // screens hide the uneven pixels of a fractional scale, so fill the window there.
  const fill = fit < 1 || (view.dpr >= 1.5 && fit < Math.ceil(2 * view.dpr));
  return { x: frame.width / 2, y: frame.height / 2, scale: fill ? fit : Math.floor(fit) };
}

export function needsCamera(frame: SceneRect, view: Viewport): boolean {
  return wholeShot(frame, view).scale < Math.ceil(2 * view.dpr);
}

function union(a: SceneRect, b: SceneRect): SceneRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y };
}

export function workShots(focus: SceneFocus, view: Viewport): Shot[] {
  const scale = Math.ceil(2 * view.dpr);
  const areas = [focus.work];
  for (const area of [focus.yard, focus.floor, focus.hook]) {
    if (!area) continue;
    const i = areas.findIndex((current) => {
      const combined = union(current, area);
      return combined.width * scale <= view.width && combined.height * scale <= view.height;
    });
    if (i < 0) areas.push(area);
    else areas[i] = union(areas[i], area);
  }
  return areas.map((area) => {
    const cropWidth = Math.min(focus.frame.width, view.width / scale);
    const cropHeight = Math.min(focus.frame.height, view.height / scale);
    return {
      x: clamp(area.x + area.width / 2, cropWidth / 2, focus.frame.width - cropWidth / 2),
      y: clamp(area.y + area.height / 2, cropHeight / 2, focus.frame.height - cropHeight / 2),
      scale,
    };
  });
}

export function easeShot(from: Shot, to: Shot, progress: number): Shot {
  const t = clamp(progress, 0, 1);
  if (t === 0) return from;
  if (t === 1) return to;
  const mix = t * t * (3 - 2 * t);
  const lerp = (a: number, b: number): number => a + (b - a) * mix;
  // Ease the visible span in scene coordinates so zoom and pan move together.
  return { x: lerp(from.x, to.x), y: lerp(from.y, to.y), scale: 1 / lerp(1 / from.scale, 1 / to.scale) };
}

export function composition(frame: SceneRect, view: Viewport, shot: Shot, atRest: boolean) {
  const width = Math.min(frame.width * shot.scale, view.width);
  const height = Math.min(frame.height * shot.scale, view.height);
  const cropWidth = width / shot.scale;
  const cropHeight = height / shot.scale;
  const left = (view.width - width) / 2;
  const x = (shot.x - cropWidth / 2) * shot.scale;
  const y = (shot.y - cropHeight / 2) * shot.scale;
  const align = atRest ? Math.round : (n: number) => n;
  return {
    source: {
      x: clamp(align(x) / shot.scale, 0, frame.width - cropWidth),
      y: clamp(align(y) / shot.scale, 0, frame.height - cropHeight),
      width: cropWidth,
      height: cropHeight,
    },
    dest: { x: align(left), y: view.height - height, width, height },
  };
}

export class Camera {
  private manual: 'whole' | 'work' | null = null;
  private manualUntil = 0;
  private overviewUntil = 0;
  private nextOverview = Infinity;
  private workIndex = 0;
  private nextWork = 0;
  private from: Shot | null = null;
  private target: Shot | null = null;
  private started = 0;
  private showingWhole = true;
  private reduced: boolean | undefined;
  private viewport: Viewport | null = null;

  overview(now: number): void {
    this.overviewUntil = now + CAMERA_TRAVEL + OVERVIEW_HOLD;
    this.nextOverview = now + OVERVIEW_INTERVAL;
  }

  toggle(now: number): void {
    this.manual = this.showingWhole ? 'work' : 'whole';
    this.manualUntil = now + MANUAL_HOLD;
    this.overviewUntil = 0;
    this.nextOverview = now + OVERVIEW_INTERVAL;
    if (this.manual === 'work') this.nextWork = now + WORK_HOLD;
  }

  sample(now: number, focus: SceneFocus, view: Viewport, reduced: boolean) {
    const whole = wholeShot(focus.frame, view);
    if (!needsCamera(focus.frame, view)) {
      this.from = this.target = null;
      this.manual = null;
      this.showingWhole = true;
      this.nextWork = 0;
      return { shot: whole, atRest: true };
    }

    if (now >= this.manualUntil) this.manual = null;
    if (!this.manual && now >= this.nextOverview) this.overview(now);
    const showWhole = this.manual ? this.manual === 'whole' : now < this.overviewUntil;
    if ((this.showingWhole && !showWhole) || this.nextWork === 0) {
      this.workIndex = 0;
      this.nextWork = now + WORK_HOLD;
    } else if (!showWhole && now >= this.nextWork) {
      this.workIndex++;
      this.nextWork = now + WORK_HOLD;
    }
    this.showingWhole = showWhole;
    const shots = showWhole ? [whole] : workShots(focus, view);
    const desired = shots[showWhole ? 0 : this.workIndex % shots.length];
    const resized = this.viewport?.width !== view.width || this.viewport.height !== view.height
      || this.viewport.dpr !== view.dpr;
    this.viewport = view;
    const cut = resized || reduced || reduced !== this.reduced;
    this.reduced = reduced;

    if (cut || !this.from || !this.target) {
      this.from = this.target = desired;
      return { shot: desired, atRest: true };
    }

    const progress = (now - this.started) / CAMERA_TRAVEL;
    const current = easeShot(this.from, this.target, progress);
    // Ignore small shifts in moving artwork and finish pans before reframing it.
    const distance = Math.hypot(desired.x - this.target.x, desired.y - this.target.y);
    if (desired.scale !== this.target.scale || (progress >= 1 && distance >= 8)) {
      this.from = current;
      this.target = desired;
      this.started = now;
      return { shot: current, atRest: false };
    }
    return { shot: progress >= 1 ? this.target : current, atRest: progress >= 1 };
  }
}
