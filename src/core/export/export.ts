import { stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { strHash } from '../../engine/hash.ts';
import { type SceneRect, Site } from '../../site/site.ts';
import { guessArchetype, readBlueprint, type Blueprint } from '../blueprint.ts';
import { projectIdentity, Scanner } from '../scan.ts';
import { readStatus } from '../status.ts';
import { glyphs } from './font.ts';
import { Gif, palette } from './gif.ts';
import { readHistory, type Keyframe } from './history.ts';
import { png } from './png.ts';
import { installImageData } from './image-data.ts';

type Background = 'sky' | 'dark' | 'transparent';
const backgrounds = { sky: [191, 217, 232, 255], dark: [31, 40, 55, 255], transparent: [0, 0, 0, 0] };
const MARGIN = 8;
const CAPTION_GAP = 12;
const MAX_PIXELS = 16_000_000;

function siteFor(seed: number, blueprint: Blueprint | null, metrics: Keyframe['metrics']): Site {
  const site = new Site();
  site.seed = seed;
  site.archetype = blueprint?.archetype ?? guessArchetype(metrics);
  site.style = blueprint?.style ?? {};
  return site;
}

function captionText(text: string): string {
  return text.normalize('NFD').replace(/\p{Mark}/gu, '').toUpperCase().replace(/[^ A-Z0-9_.,|?-]/gu, '?');
}

function compose(image: ImageData, frame: SceneRect, canvas: SceneRect, background: Background, caption: string, lettering = 1): Uint8Array {
  const { width, height } = canvas;
  const pixels = new Uint8Array(width * height * 4);
  const packed = new Uint32Array(pixels.buffer);
  const [r, g, b, a] = backgrounds[background];
  packed.fill((a << 24) | (b << 16) | (g << 8) | r);
  const source = new Uint32Array(image.data.buffer);
  for (let y = 0; y < image.height; y++) {
    const start = ((frame.y - canvas.y + y) * width + frame.x - canvas.x);
    for (let x = 0; x < image.width; x++) {
      const ink = source[y * image.width + x];
      if (ink >>> 24) packed[start + x] = ink;
    }
  }
  const left = Math.floor((width - (caption.length * 4 - 1) * lettering) / 2);
  const top = height - MARGIN - 5 * lettering;
  const ink = background === 'dark' ? 0xffeee7d8 : 0xff342719;
  if (background === 'transparent' && caption) {
    for (let y = top - 2; y < top + 5 * lettering + 2; y++) {
      packed.fill(0xffe8d9bf, y * width + left - 3, y * width + left + caption.length * 4 * lettering + 2);
    }
  }
  for (let i = 0; i < caption.length; i++) {
    const glyph = glyphs[caption[i]];
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 3; x++) {
        if (!(Number(glyph[y]) & (4 >> x))) continue;
        const column = left + (i * 4 + x) * lettering;
        for (let dy = 0; dy < lettering; dy++) {
          const start = (top + y * lettering + dy) * width + column;
          packed.fill(ink, start, start + lettering);
        }
      }
    }
  }
  return pixels;
}

function canvasFor(frame: SceneRect, captionWidth: number, lettering = 1): SceneRect {
  const extra = Math.max(0, captionWidth - frame.width);
  return {
    x: frame.x - MARGIN - Math.floor(extra / 2), y: frame.y - MARGIN,
    width: frame.width + extra + 2 * MARGIN,
    height: frame.height + 2 * MARGIN + (captionWidth ? CAPTION_GAP + 5 * lettering : 0),
  };
}

function union(a: SceneRect, b: SceneRect): SceneRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

interface Options {
  scale?: number;
  background: Background;
  caption: boolean;
  seconds: number;
  fps: number;
  maxSize: number;
  out: string;
}

function parse(command: 'snapshot' | 'timelapse', args: string[]) {
  const options: Options = { background: 'sky', caption: true, seconds: 12, fps: 12, maxSize: 8, out: '' };
  let folder: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('-') && folder === undefined) {
      folder = arg;
      continue;
    }
    if (command === 'snapshot' && (arg === '--finished' || arg === '--no-caption')) {
      if (arg === '--no-caption') options.caption = false;
      continue;
    }
    const ranges = {
      '--scale': [1, 32, true], '--seconds': [1, 120, false], '--fps': [1, 60, true], '--max-size': [0.01, 128, false],
    } as const;
    if (arg === '--out' || arg === '--background' || arg === '--scale'
      || (command === 'timelapse' && (arg === '--seconds' || arg === '--fps' || arg === '--max-size'))) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value.`);
      if (arg === '--out') options.out = resolve(value);
      else if (arg === '--background') {
        if (value !== 'sky' && value !== 'dark' && value !== 'transparent') {
          throw new Error('--background needs sky, dark, or transparent.');
        }
        options.background = value;
      } else {
        const [min, max, whole] = ranges[arg];
        const n = Number(value);
        if (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isInteger(n))) {
          throw new Error(`${arg} needs ${whole ? 'a whole number' : 'a number'} from ${min} to ${max}.`);
        }
        switch (arg) {
          case '--scale': options.scale = n; break;
          case '--seconds': options.seconds = n; break;
          case '--fps': options.fps = n; break;
          case '--max-size': options.maxSize = n; break;
        }
      }
    } else {
      throw new Error(`Unexpected argument ${arg}. See codecrane --help.`);
    }
  }
  const root = resolve(folder ?? '.');
  options.out ||= join(root, command === 'snapshot' ? 'codecrane.png' : 'codecrane.gif');
  return { root, options };
}

async function save(file: string, data: Buffer, canvas: SceneRect, scale: number): Promise<void> {
  await writeFile(file, data);
  console.log(`${file} (${canvas.width * scale} × ${canvas.height * scale} px, ${data.length.toLocaleString('en-US')} bytes)`);
}

export async function runExport(command: 'snapshot' | 'timelapse', args: string[]): Promise<void> {
  const { root, options } = parse(command, args);
  if (!(await stat(root).catch(() => null))?.isDirectory()) throw new Error(`${root} is not a folder.`);
  installImageData();
  if (command === 'timelapse') return timelapse(root, options);
  const [snap, blueprint, status] = await Promise.all([new Scanner(root).scan(), readBlueprint(root), readStatus(root)]);
  const site = siteFor(snap.seed, blueprint, snap.metrics);
  site.setMetrics({ modules: snap.metrics.modules, failingTests: status.failingTests });
  site.settle();
  const name = captionText(snap.name);
  const caption = options.caption
    ? `${name.length > 36 ? name.slice(0, 33) + '...' : name} | ${number(snap.loc)} LINES | ${number(snap.files)} FILES | ${site.archetype.toUpperCase()}`
    : '';
  const frame = site.frameBounds();
  const canvas = canvasFor(frame, caption.length * 4);
  const scale = options.scale ?? Math.max(1, Math.round(1200 / Math.max(canvas.width, canvas.height)));
  if (canvas.width * canvas.height * scale ** 2 > MAX_PIXELS) throw new Error('Snapshot is too large. Reduce --scale.');
  const pixels = compose(site.render(), frame, canvas, options.background, caption);
  await save(options.out, png(canvas.width, canvas.height, pixels, scale, 4, blueprint?.reason), canvas, scale);
}

const number = (value: number): string => value.toLocaleString('en-US');
const historyCaption = (frame: Keyframe): string => `${frame.date} | ${number(frame.loc)} LINES`;

const STEP = 1 / 6;

function emptySite(keys: Keyframe[], seed: number, blueprint: Blueprint | null): Site {
  const head = keys.at(-1)!.metrics;
  const site = siteFor(seed, blueprint, head);
  site.setMetrics(head);
  site.setMetrics({ modules: [], failingTests: 0 }, true);
  site.settle();
  return site;
}

function transitionSteps(site: Site, keys: Keyframe[]): number[] {
  return keys.map(({ metrics }) => {
    site.setMetrics(metrics, true);
    let steps = 0;
    do {
      site.update(STEP, false);
      if (++steps > 4_000) throw new Error('The construction animation did not settle.');
    } while (site.busy);
    // Allow the crane and water level to finish easing before moving on.
    for (let i = 0; i < 24; i++) site.update(STEP, false);
    return steps + 24;
  });
}

function frameBudget(seconds: number, fps: number) {
  const total = Math.max(5, Math.round(seconds * fps));
  const hold = Math.min(2, seconds / 3);
  const end = Math.min(total - 1, Math.max(3, Math.round(total * (1 - hold / seconds))));
  const bare = Math.min(end - 2, Math.max(1, Math.round(total * Math.min(0.33 / seconds, 0.12))));
  const firstEnd = Math.min(end - 1, Math.max(bare + 1, Math.floor(total / 4)));
  return { total, end, bare, firstEnd };
}

function* animation(
  keys: Keyframe[], seed: number, blueprint: Blueprint | null, steps: number[],
  seconds: number, fps: number,
): Generator<{ site: Site; caption: string; delay: number; repeat: boolean; final: boolean }> {
  const site = emptySite(keys, seed, blueprint);
  const { total, end, bare, firstEnd } = frameBudget(seconds, fps);
  const duration = Math.round(seconds * 100);
  const laterWeights = steps.slice(1).map(Math.sqrt);
  const weight = laterWeights.reduce((sum, next) => sum + next, 0);
  const minimum = Math.min(4, Math.floor((end - firstEnd) / laterWeights.length));
  const slack = end - firstEnd - minimum * laterWeights.length;
  let weightUsed = 0;
  const ends = [firstEnd, ...laterWeights.map((value, i) => {
    weightUsed += value;
    return firstEnd + minimum * (i + 1) + Math.round(slack * weightUsed / weight);
  })];

  let key = -1;
  let advanced = 0;
  let caption = `${keys[0].date} | 0 LINES`;
  for (let i = 0; i < total; i++) {
    if (i > bare && i <= end) {
      if (key < 0 || i > ends[key]) {
        site.setMetrics(keys[++key].metrics, true);
        caption = historyCaption(keys[key]);
        advanced = 0;
      }
      const start = key === 0 ? bare : ends[key - 1];
      const target = Math.round(steps[key] * (i - start) / (ends[key] - start));
      while (advanced < target) {
        // Hold the decorative clock at the snapshot phase. The crane still follows its build cycle.
        site.update(STEP, false);
        advanced++;
      }
      if (i === end) site.settle(); // Canonicalize tiny residual easing after construction has finished.
    }
    const delay = Math.round((i + 1) * duration / total) - Math.round(i * duration / total);
    yield { site, caption, delay, repeat: (i > 0 && i <= bare) || i > end, final: i === end };
  }
}

async function timelapse(root: string, options: Options): Promise<void> {
  const start = performance.now();
  const [identity, blueprint, status] = await Promise.all([projectIdentity(root), readBlueprint(root), readStatus(root)]);
  const seed = strHash(identity);
  let fps = options.fps;
  let scale = options.scale;
  const budget = Math.floor(options.maxSize * 1024 * 1024);
  const sampleLimit = (rate: number): number => {
    const { end, firstEnd } = frameBudget(options.seconds, rate);
    return Math.min(60, 1 + Math.max(1, Math.floor((end - firstEnd) / 4)));
  };
  const { frames: history, commits, blobReads, cacheHits } = await readHistory(root, console.error, sampleLimit(fps));
  console.error(`${history.length}/${commits} commits sampled, ${blobReads} blobs read, ${cacheHits} cache hits (${((performance.now() - start) / 1000).toFixed(2)} s)`);
  history.at(-1)!.metrics.failingTests = status.failingTests;
  let frames = history;
  let steps = transitionSteps(emptySite(frames, seed, blueprint), frames);
  for (;;) {
    const count = Math.min(history.length, sampleLimit(fps));
    if (count !== frames.length) {
      frames = Array.from({ length: count }, (_, i) => history[Math.round(i * (history.length - 1) / (count - 1))]);
      steps = transitionSteps(emptySite(frames, seed, blueprint), frames);
    }
    const walk = () => animation(frames, seed, blueprint, steps, options.seconds, fps);
    let bounds: SceneRect | undefined;
    for (const { site } of walk()) {
      const frame = site.frameBounds();
      bounds = bounds ? union(bounds, frame) : frame;
    }
    const lettering = 2;
    const canvas = canvasFor(bounds!, Math.max(...frames.map((frame) => historyCaption(frame).length * 4 * lettering)), lettering);
    scale ??= Math.max(1, Math.round(800 / Math.max(canvas.width, canvas.height)));
    const draw = (site: Site, caption: string) => compose(site.render(), site.frameBounds(), canvas, options.background, caption, lettering);
    const fits = canvas.width * canvas.height * scale ** 2 <= MAX_PIXELS
      && Math.max(canvas.width, canvas.height) * scale <= 65535;
    if (fits) {
      console.error(`Rendering GIF at ${fps} fps, scale ${scale}`);
      const histogram = new Map<number, number>();
      const finalColors = new Set<number>();
      for (const { site, caption, repeat, final } of walk()) {
        if (repeat) continue;
        for (const pixel of new Uint32Array(draw(site, caption).buffer)) {
          if (pixel >>> 24 === 0) continue;
          const rgb = pixel & 0xffffff;
          if (final) finalColors.add(rgb);
          histogram.set(rgb, (histogram.get(rgb) ?? 0) + 1);
        }
      }
      const { indices, table } = palette(histogram, finalColors);
      const gif = new Gif(canvas.width, canvas.height, scale, table, options.background === 'transparent');
      let indexed: Uint8Array | undefined;
      for (const { site, caption, delay, repeat } of walk()) {
        if (!repeat || !indexed) {
          const pixels = new Uint32Array(draw(site, caption).buffer);
          indexed = Uint8Array.from(pixels, (pixel) => pixel >>> 24 ? indices.get(pixel & 0xffffff)! : 0);
        }
        gif.add(indexed, delay);
        if (gif.size > budget) break;
      }
      if (gif.size <= budget) return save(options.out, gif.finish(), canvas, scale);
    }
    if (scale > 1) {
      scale--;
      console.error(`Reducing scale to ${scale} to fit the output limit.`);
    } else if (fps > 1) {
      fps = Math.max(1, Math.floor(fps * 0.75));
      console.error(`Reducing frame rate to ${fps} fps to fit the output limit.`);
    } else {
      throw new Error('GIF exceeds --max-size even at scale 1 and 1 fps. Increase the limit or shorten --seconds.');
    }
  }
}
