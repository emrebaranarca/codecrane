import { stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { strHash } from '../../engine/hash.ts';
import { type SceneRect, Site } from '../../site/site.ts';
import { guessArchetype, readBlueprint, type Blueprint } from '../blueprint.ts';
import { projectIdentity, Scanner } from '../scan.ts';
import { readStatus } from '../status.ts';
import { glyphs } from './font.ts';
import { Gif, palette } from './gif.ts';
import { growthKeys, readHistory, type Keyframe } from './history.ts';
import { png } from './png.ts';
import { installImageData } from './image-data.ts';

type Background = 'sky' | 'dark' | 'transparent';
const backgrounds = { sky: [191, 217, 232, 255], dark: [31, 40, 55, 255], transparent: [0, 0, 0, 0] };
const MARGIN = 8;
const CAPTION_INK = { sky: 0xff342719, dark: 0xffeee7d8, transparent: 0xff342719 };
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

function compose(image: ImageData, frame: Pick<SceneRect, 'x' | 'y'>, canvas: SceneRect, background: Background, caption: string, lettering = 1, pixels = new Uint8Array(canvas.width * canvas.height * 4)): Uint8Array {
  const { width, height } = canvas;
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
  const lines = caption.split('\n');
  const ink = CAPTION_INK[background];
  for (const [line, text] of lines.entries()) {
    if (!text) continue;
    const left = Math.floor((width - (text.length * 4 - 1) * lettering) / 2);
    const top = height - MARGIN - (7 * (lines.length - line) - 2) * lettering;
    if (background === 'transparent') {
      for (let y = top - 2; y < top + 5 * lettering + 2; y++) {
        packed.fill(0xffe8d9bf, y * width + left - 3, y * width + left + text.length * 4 * lettering + 2);
      }
    }
    for (let i = 0; i < text.length; i++) {
      const glyph = glyphs[text[i]];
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
  }
  return pixels;
}

function canvasFor(frame: SceneRect, captionWidth: number, lettering = 1, lines = 1): SceneRect {
  const extra = Math.max(0, captionWidth - frame.width);
  return {
    x: frame.x - MARGIN - Math.floor(extra / 2), y: frame.y - MARGIN,
    width: frame.width + extra + 2 * MARGIN,
    height: frame.height + 2 * MARGIN + (captionWidth ? CAPTION_GAP + (7 * lines - 2) * lettering : 0),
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
  const frame = site.frameBounds();
  const lettering = Math.max(2, Math.ceil(frame.width / 250));
  const name = captionText(snap.name);
  const fields = options.caption ? [
    name.length > 36 ? name.slice(0, 33) + '...' : name,
    `${number(snap.loc)} LINES`, `${number(snap.files)} FILES`, site.archetype.toUpperCase(),
  ] : [];
  const lines: string[] = [];
  for (const field of fields) {
    const combined = lines.length ? `${lines.at(-1)} | ${field}` : field;
    if (lines.length && combined.length * 4 * lettering <= frame.width) lines[lines.length - 1] = combined;
    else lines.push(field);
  }
  const caption = lines.join('\n');
  const canvas = canvasFor(frame, Math.max(0, ...lines.map((line) => line.length * 4 * lettering)), lettering, lines.length);
  const scale = options.scale ?? Math.max(1, Math.round(1200 / Math.max(canvas.width, canvas.height)));
  if (canvas.width * canvas.height * scale ** 2 > MAX_PIXELS) throw new Error('Snapshot is too large. Reduce --scale.');
  const pixels = compose(site.render(), frame, canvas, options.background, caption, lettering);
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
    // Finish easing between milestones without spending extra screen time on it.
    site.settle();
    return steps;
  });
}

function frameBudget(seconds: number, fps: number) {
  const total = Math.max(5, Math.round(seconds * fps));
  const hold = Math.min(2, seconds / 3);
  const end = Math.min(total - 1, Math.max(3, Math.round(total * (1 - hold / seconds))));
  const bare = Math.min(end - 2, Math.max(1, Math.round(total * 0.5 / seconds)) - 1);
  return { total, end, bare };
}

function* animation(
  keys: Keyframe[], seed: number, blueprint: Blueprint | null, steps: number[],
  seconds: number, fps: number,
): Generator<{ site: Site; caption: string; delay: number; repeat: boolean; final: boolean }> {
  const site = emptySite(keys, seed, blueprint);
  const { total, end, bare } = frameBudget(seconds, fps);
  const duration = Math.round(seconds * 100);
  const weights = keys.map((key, i) => steps[i] > 1 ? Math.abs(key.loc - (keys[i - 1]?.loc ?? 0)) : 0);
  const minimum = Math.min(3, Math.floor((end - bare) / keys.length));
  const slack = end - bare - minimum * keys.length;
  const rest = weights.slice(1).reduce((sum, next) => sum + next, 0);
  const firstMinimum = weights[0] ? minimum : 1;
  const firstShare = weights[0] / (rest + weights[0] || 1);
  const firstExtra = Math.min(slack, Math.max(0, Math.floor(total / 4) - minimum), Math.round(slack * firstShare));
  const laterSlack = slack - firstExtra + minimum - firstMinimum;
  let weightUsed = 0;
  const firstEnd = bare + firstMinimum + firstExtra;
  const ends = [firstEnd, ...weights.slice(1).map((value, i) => {
    weightUsed += rest ? value : 1;
    return firstEnd + minimum * (i + 1) + Math.round(laterSlack * weightUsed / (rest || keys.length - 1));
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
      if (i === ends[key]) site.settle();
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
    const { end, bare } = frameBudget(options.seconds, rate);
    return Math.min(60, Math.max(2, Math.floor((end - bare) / 5)));
  };
  const { frames: history, probes, commits, blobReads, cacheHits } = await readHistory(root, console.error, sampleLimit(fps));
  console.error(`${history.length} keyframes from ${probes.length}/${commits} commits probed, ${blobReads} blobs read, ${cacheHits} cache hits (${((performance.now() - start) / 1000).toFixed(2)} s)`);
  history.at(-1)!.metrics.failingTests = status.failingTests;
  for (;;) {
    const frames = growthKeys(probes, sampleLimit(fps));
    const steps = transitionSteps(emptySite(frames, seed, blueprint), frames);
    const walk = () => animation(frames, seed, blueprint, steps, options.seconds, fps);
    const { end, bare, total } = frameBudget(options.seconds, fps);
    const origins = new Int32Array(total * 2);
    let position = 0;
    let bounds: SceneRect | undefined;
    for (const { site } of walk()) {
      const frame = site.frameBounds();
      bounds = bounds ? union(bounds, frame) : frame;
      origins[position++] = frame.x;
      origins[position++] = frame.y;
    }
    const lettering = 2;
    const canvas = canvasFor(bounds!, Math.max(...frames.map((frame) => historyCaption(frame).length * 4 * lettering)), lettering);
    const longSide = Math.max(canvas.width, canvas.height);
    const pixels = canvas.width * canvas.height;
    const ceiling = Math.max(1, Math.min(Math.floor(Math.sqrt(MAX_PIXELS / pixels)), Math.floor(65535 / longSide)));
    scale = Math.min(options.scale ?? Math.max(1, Math.floor(1200 / longSide)), ceiling);
    if (pixels > MAX_PIXELS || longSide > 65535) throw new Error('GIF canvas is too large.');
    const rgba = new Uint8Array(pixels * 4);
    const packed = new Uint32Array(rgba.buffer);
    const draw = (site: Site, caption: string, frame: number) => {
      compose(site.render(), { x: origins[frame * 2], y: origins[frame * 2 + 1] },
        canvas, options.background, caption, lettering, rgba);
      const bars = Math.max(1, Math.ceil(2 * options.seconds * (end - bare) / total));
      const progress = Math.floor(Math.max(0, Math.min(end, frame) - bare) * bars / (end - bare)) / bars;
      const width = Math.floor(canvas.width / 2);
      const start = (canvas.height - 4) * canvas.width + Math.floor((canvas.width - width) / 2);
      packed.fill(CAPTION_INK[options.background], start, start + Math.round(width * progress));
    };

    const histogram = new Map<number, number>();
    const finalColors = new Set<number>();
    const anchors = new Set([0, ...Array.from({ length: 6 }, (_, i) => Math.round(end * (i + 1) / 6))]);
    let i = 0;
    for (const { site, caption, repeat, final } of walk()) {
      const delayWeight = final ? total - end : i === 0 ? bare + 1 : 1;
      if (!repeat) {
        draw(site, caption, i);
        for (const pixel of packed) {
          if (pixel >>> 24 === 0) continue;
          const rgb = pixel & 0xffffff;
          if (final) finalColors.add(rgb);
          histogram.set(rgb, (histogram.get(rgb) ?? 0) + delayWeight);
        }
      }
      i++;
    }
    const { indices, table, reduced } = palette(histogram, finalColors);
    const index = (source: Uint32Array, target = new Uint8Array(pixels)) => {
      for (let i = 0; i < source.length; i++) {
        const pixel = source[i];
        target[i] = pixel >>> 24 ? indices.get(pixel & 0xffffff)! : 0;
      }
      return target;
    };
    // Prepare scale-estimate samples only if the first encoding exceeds the budget.
    let indexedSamples: Map<number, Uint8Array> | undefined;
    const transparent = options.background === 'transparent';
    for (; scale >= 1; scale--) {
      if (pixels * scale ** 2 > MAX_PIXELS || longSide * scale > 65535) continue;
      if (indexedSamples) {
        const sampleGif = new Gif(canvas.width, canvas.height, scale, table, transparent);
        for (const anchor of anchors) {
          sampleGif.add(indexedSamples.get(anchor)!, 1, indexedSamples.get(anchor - 1));
        }
        // Each sample uses its actual predecessor, so these bytes are a lower bound.
        if (sampleGif.size > budget) continue;
      }
      console.error(`Rendering GIF at ${fps} fps, scale ${scale}`);
      const gif = new Gif(canvas.width, canvas.height, scale, table, transparent);
      let indexed = new Uint8Array(pixels);
      let scratch = new Uint8Array(pixels);
      let frame = 0;
      for (const { site, caption, delay, repeat } of walk()) {
        if (!repeat) {
          const sample = indexedSamples?.get(frame);
          if (sample) scratch.set(sample);
          else {
            draw(site, caption, frame);
            index(packed, scratch);
          }
          [indexed, scratch] = [scratch, indexed];
        }
        gif.add(indexed, delay);
        if (gif.size > budget) break;
        frame++;
      }
      if (gif.size <= budget) {
        if (reduced) console.error(`GIF colors reduced from ${histogram.size} to 255.`);
        return save(options.out, gif.finish(), canvas, scale);
      }
      if (!indexedSamples && scale > 1) {
        indexedSamples = new Map();
        i = 0;
        for (const { site, caption } of walk()) {
          if (anchors.has(i) || anchors.has(i + 1)) {
            draw(site, caption, i);
            indexedSamples.set(i, index(packed));
          }
          if (++i > end) break;
        }
      }
    }
    if (fps === 1) throw new Error('GIF exceeds --max-size even at scale 1 and 1 fps. Increase the limit or shorten --seconds.');
    fps = Math.max(1, Math.floor(fps * 0.75));
    console.error(`Reducing frame rate to ${fps} fps to fit the output limit.`);
  }
}
