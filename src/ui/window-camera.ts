import type { SceneFocus } from '../site/site';
import { Camera, composition, needsCamera } from './camera';
import { cropFade, FADE_BAND } from './crop-fade';
import { blit, contentSize } from './loop';

export class WindowCamera {
  private readonly camera = new Camera();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly source = document.createElement('canvas');
  private readonly sourceContext = this.source.getContext('2d')!;
  private frame: ImageData | null = null;
  private focus: SceneFocus | null = null;
  private raf = 0;
  private needsUpload = false;
  private fade: ReturnType<typeof cropFade> | null = null;
  private measured: ReturnType<typeof contentSize> = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    canvas.addEventListener('click', (event) => this.click(event.clientX, event.clientY));
    this.reduced.addEventListener('change', () => this.present());
    new ResizeObserver(() => this.present()).observe(canvas.parentElement!);
  }

  click(x: number, y: number): void {
    if (!this.lastComposition) return;
    const bounds = this.canvas.getBoundingClientRect();
    const px = Math.floor((x - bounds.left) * this.canvas.width / bounds.width);
    const py = Math.floor((y - bounds.top) * this.canvas.height / bounds.height);
    const { source, dest } = this.lastComposition;
    if (px < dest.x || px >= dest.x + dest.width || py < dest.y || py >= dest.y + dest.height) return;
    const sx = Math.floor(source.x + (px + 0.5 - dest.x) * source.width / dest.width);
    const sy = Math.floor(source.y + (py + 0.5 - dest.y) * source.height / dest.height);
    if (!this.frame?.data[(sy * this.frame.width + sx) * 4 + 3]) return;
    this.camera.toggle(performance.now());
    this.present();
  }

  overview(): void {
    this.camera.overview(performance.now());
  }

  draw(frame: ImageData, focus: SceneFocus): void {
    this.frame = frame;
    this.focus = focus;
    this.needsUpload = true;
    this.present();
  }

  private lastComposition: ReturnType<typeof composition> | null = null;
  private view = { width: 0, height: 0, dpr: 1 };

  private present(now = performance.now(), measure = true): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!this.frame || !this.focus || document.hidden) return;

    if (measure) {
      const size = this.measured = contentSize(this.canvas);
      if (!size) return;
      this.view = {
        width: Math.floor(size.width * size.dpr),
        height: Math.floor(size.height * size.dpr),
        dpr: size.dpr,
      };
    }
    const view = this.view;
    if (view.width < 1 || view.height < 1) return;
    const { frame } = this.focus;
    const { shot, atRest } = this.camera.sample(now, this.focus, view, this.reduced.matches);
    if (!needsCamera(frame, view)) {
      this.lastComposition = null;
      this.setFade(null);
      blit(this.canvas, this.frame, this.measured);
      return;
    }

    if (this.needsUpload) {
      if (this.source.width !== frame.width || this.source.height !== frame.height) {
        this.source.width = frame.width;
        this.source.height = frame.height;
      }
      this.sourceContext.putImageData(this.frame, 0, 0);
      this.needsUpload = false;
    }
    if (this.canvas.width !== view.width || this.canvas.height !== view.height) {
      this.canvas.width = view.width;
      this.canvas.height = view.height;
    }
    this.canvas.style.width = `${view.width / view.dpr}px`;
    this.canvas.style.height = `${view.height / view.dpr}px`;

    const ctx = this.canvas.getContext('2d')!;
    const { source, dest } = this.lastComposition = composition(frame, view, shot, atRest);
    this.setFade(cropFade(source, this.frame));
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.drawImage(this.source, source.x, source.y, source.width, source.height,
      dest.x, dest.y, dest.width, dest.height);
    if (!atRest) this.raf = requestAnimationFrame((time) => this.present(time, false));
  }

  private setFade(fade: ReturnType<typeof cropFade> | null): void {
    if (this.fade?.left === fade?.left && this.fade?.right === fade?.right
      && this.fade?.top === fade?.top && this.fade?.bottom === fade?.bottom) return;
    this.fade = fade;
    const band = FADE_BAND * 100;
    const gradient = (direction: string, start: number, end: number) =>
      `linear-gradient(${direction}, rgba(0,0,0,${1 - start}), black ${band}%, black ${100 - band}%, rgba(0,0,0,${1 - end}))`;
    if (fade && (fade.left || fade.right || fade.top || fade.bottom)) {
      const horizontal = gradient('to right', fade.left, fade.right);
      const vertical = gradient('to bottom', fade.top, fade.bottom);
      this.canvas.style.setProperty('--camera-mask', `${horizontal}, ${vertical}`);
    } else {
      this.canvas.style.removeProperty('--camera-mask');
    }
  }
}
