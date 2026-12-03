// node scripts/render-camera.ts <out.png>
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Camera, CAMERA_TRAVEL, composition } from '../src/ui/camera.ts';
import { cropFade, FADE_BAND } from '../src/ui/crop-fade.ts';
import { png } from './png.ts';
import { loadSite } from './site-node.ts';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node scripts/render-camera.ts <out.png>');
  process.exit(1);
}

const size = 280;
const panelHeight = 350;
const gap = 6;
const header = 20;
const stage = { width: 272, height: 319, dpr: 1 };
const labels = [
  ['TOWER WHOLE', 'TOWER EARLY', 'TOWER LATE', 'TOWER WORK', 'TOWER YARD'],
  ['CASTLE WHOLE', 'CASTLE EARLY', 'CASTLE LATE', 'CASTLE WORK', 'CASTLE YARD'],
];
const glyphs: Record<string, string> = {
  ' ': '00000', '0': '75557', '1': '26227', '5': '74617', '8': '75757', A: '25755', C: '74447', D: '65556', E: '74647', H: '55755',
  I: '72227', K: '55655', L: '44447', N: '57755', O: '75557', R: '65655', S: '74316', T: '72222',
  W: '55577', Y: '55222',
};
const width = gap + (size + gap) * labels[0].length;
const height = gap + (panelHeight + header + gap) * labels.length;
const rgb = new Uint8Array(width * height * 3).fill(15);
function label(text: string, center: number, top: number, scale: number): void {
  const left = center - text.length * 2 * scale;
  for (const [i, letter] of [...text].entries()) {
    for (const [y, bits] of [...glyphs[letter]].entries()) {
      for (let x = 0; x < 3; x++) {
        if (!(Number(bits) & (4 >> x))) continue;
        for (let dy = 0; dy < scale; dy++) {
          const pixel = ((top + y * scale + dy) * width + left + (i * 4 + x) * scale) * 3;
          rgb.fill(224, pixel, pixel + scale * 3);
        }
      }
    }
  }
}

const { Site, close } = await loadSite();
try {
  for (const [row, archetype] of (['tower', 'castle'] as const).entries()) {
    const site = new Site();
    site.archetype = archetype;
    site.seed = 12;
    // 15k total, with enough code in the main module for exactly 26 floors.
    site.setMetrics({
      modules: archetype === 'tower'
        ? [{ name: 'src', loc: 11400, files: 18 }, { name: 'lib', loc: 3600, files: 8 }]
        : [{ name: 'src', loc: 80, files: 2 }],
      sessionLines: 600,
      failingTests: 0,
    });
    site.settle();
    const frame = site.render(0.6, true);
    const focus = site.focus()!;
    const camera = new Camera();
    camera.overview(0);
    const whole = camera.sample(0, focus, stage, false);
    camera.sample(5800, focus, stage, false);
    const early = camera.sample(5800 + CAMERA_TRAVEL / 3, focus, stage, false);
    const late = camera.sample(5800 + CAMERA_TRAVEL * 2 / 3, focus, stage, false);
    const work = camera.sample(5800 + CAMERA_TRAVEL, focus, stage, false);
    camera.sample(13800, focus, stage, false);
    const yard = camera.sample(13800 + CAMERA_TRAVEL, focus, stage, false);
    [whole, early, late, work, yard].forEach(({ shot, atRest }, col) => {
      const { source, dest } = composition(focus.frame, stage, shot, atRest);
      const left = gap + col * (size + gap);
      const top = gap + row * (panelHeight + header + gap);
      label(labels[row][col], left + size / 2, top + 5, 2);
      const fade = cropFade(source, frame);
      const ramp = (position: number, span: number) => Math.max(0, 1 - position / (span * FADE_BAND));
      for (let y = 0; y < panelHeight; y++) {
        for (let x = 0; x < size; x++) {
          const dx = x + 0.5 - 4 - dest.x;
          const dy = y + 0.5 - 4 - dest.y;
          const inside = dx >= 0 && dx < dest.width && dy >= 0 && dy < dest.height;
          const sx = Math.floor(source.x + dx / shot.scale);
          const sy = Math.floor(source.y + dy / shot.scale);
          const from = (sy * frame.width + sx) * 4;
          const to = ((top + header + y) * width + left + x) * 3;
          const alpha = inside ? frame.data[from + 3] / 255
            * (1 - fade.left * ramp(dx, stage.width) - fade.right * ramp(stage.width - dx, stage.width))
            * (1 - fade.top * ramp(y + 0.5 - 4, stage.height)
              - fade.bottom * ramp(stage.height - (y + 0.5 - 4), stage.height)) : 0;
          const desktop = (Math.floor(x / 12) + Math.floor(y / 12)) % 2 ? [79, 89, 105] : [53, 62, 76];
          for (let k = 0; k < 3; k++) {
            const bg = desktop[k];
            rgb[to + k] = alpha ? Math.round(frame.data[from + k] * alpha + bg * (1 - alpha)) : bg;
          }
        }
      }
      // Approximate the page's caption under the stage on the desktop.
      const captionTop = top + header + 325;
      const center = left + size / 2;
      for (let y = 0; y < 21; y++) {
        const inset = y < 3 || y > 17 ? 3 : 0;
        const start = ((captionTop + y) * width + center - 63 + inset) * 3;
        rgb.fill(31, start, start + (126 - 2 * inset) * 3);
      }
      label(archetype === 'tower' ? 'TOWER  15000 LINES' : 'CASTLE  80 LINES', center, captionTop + 8, 1);
    });
  }
} finally {
  await close();
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(width, height, rgb, 1));
