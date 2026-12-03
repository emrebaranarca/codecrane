// node scripts/render-progress.ts <out.png> [kind ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { KIND_NAMES, type ArchetypeName } from '../src/site/catalog.ts';
import { png } from './png.ts';
import { loadSite } from './site-node.ts';

const [out, ...named] = process.argv.slice(2);
const kinds = named.length ? named : ['tower', 'cabin', 'castle', 'lighthouse', 'funfair', 'bridge'];
if (!out || kinds.some((kind) => !(KIND_NAMES as readonly string[]).includes(kind))) {
  console.error(`Usage: node scripts/render-progress.ts <out.png> [${KIND_NAMES.join(' | ')} ...]`);
  process.exit(1);
}

const cells = [
  { progress: 0, sessionLines: 0, label: '0%' },
  { progress: 0.2, sessionLines: 0, label: '20%' },
  { progress: 0.5, sessionLines: 0, label: '50%' },
  { progress: 0.9, sessionLines: 0, label: '90%' },
  { progress: 0.5, sessionLines: 150, label: '50% +150' },
  { progress: 0.5, sessionLines: 1500, label: '50% +1500' },
];
const { Site, close } = await loadSite();
const frames = [];
try {
  for (const kind of kinds) {
    for (const { progress, sessionLines } of cells) {
      const site = new Site();
      site.archetype = kind as ArchetypeName;
      site.seed = 12;
      site.setMetrics({
        modules: [5_050, 2_260, 690].map((lines, i) => {
          return { name: `folder${i}`, loc: lines, files: Math.max(1, Math.round(lines / 150)) };
        }),
        failingTests: 0, sessionLines,
      });
      site.settle();
      frames.push(site.render(progress));
    }
  }
} finally {
  await close();
}

const cellWidth = Math.max(...frames.map((f) => f.width)) + 12;
const bottoms: number[] = [];
let height = 0;
for (let i = 0; i < frames.length; i += cells.length) {
  height += Math.max(...frames.slice(i, i + cells.length).map((frame) => frame.height)) + 19;
  bottoms.push(height - 15);
}
const width = cellWidth * cells.length;
const rgb = new Uint8Array(width * height * 3);
const sky = [191, 217, 232];
for (let i = 0; i < rgb.length; i++) rgb[i] = sky[i % 3];

const glyphs: Record<string, string> = {
  ' ': '00000', '0': '75557', '1': '26227', '2': '71247', '5': '74617',
  '9': '75717', '%': '51245', '+': '02720',
  A: '25755', B: '65656', C: '74447', D: '65556', E: '74647', F: '74644',
  G: '74557', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447',
  M: '57755', N: '57655', O: '25552', P: '65644', Q: '25573', R: '65655',
  S: '74316', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255',
  Y: '55222', Z: '71247',
};
frames.forEach((frame, i) => {
  const col = i % cells.length;
  const left = col * cellWidth + Math.floor((cellWidth - frame.width) / 2);
  const bottom = bottoms[Math.floor(i / cells.length)];
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const from = (y * frame.width + x) * 4;
      const to = ((bottom - frame.height + y) * width + left + x) * 3;
      const alpha = frame.data[from + 3] / 255;
      for (let k = 0; k < 3; k++) rgb[to + k] = Math.round(frame.data[from + k] * alpha + sky[k] * (1 - alpha));
    }
  }
  const label = col === 0 ? `${kinds[Math.floor(i / cells.length)].toUpperCase()}  ${cells[col].label}` : cells[col].label;
  const start = col * cellWidth + Math.floor((cellWidth - 8 * label.length) / 2);
  for (const [j, char] of [...label].entries()) {
    for (const [y, row] of [...glyphs[char]].entries()) {
      for (let x = 0; x < 3; x++) {
        if (!(Number(row) & (4 >> x))) continue;
        const to = ((bottom + 2 + 2 * y) * width + start + 8 * j + 2 * x) * 3;
        rgb.fill(45, to, to + 6);
        rgb.fill(45, to + width * 3, to + width * 3 + 6);
      }
    }
  }
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(width, height, rgb, 2));
console.log(`${out}: ${kinds.join(', ')}`);
