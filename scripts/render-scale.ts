// node scripts/render-scale.ts <out.png> [kind ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { KIND_NAMES, type ArchetypeName } from '../src/site/catalog.ts';
import { png } from './png.ts';
import { loadSite } from './site-node.ts';

const [out, ...named] = process.argv.slice(2);
const kinds = named.length ? named : ['tower', 'castle', 'factory', 'lighthouse', 'greenhouse', 'bridge'];
if (!out || kinds.some((kind) => !(KIND_NAMES as readonly string[]).includes(kind))) {
  console.error(`Usage: node scripts/render-scale.ts <out.png> [${KIND_NAMES.join(' | ')} ...]`);
  process.exit(1);
}

const sizes = [1_000, 10_000, 100_000, 1_000_000];
const labels = ['1K', '10K', '100K', '1M'];
const { Site, close } = await loadSite();
const frames = [];
try {
  for (const kind of kinds) {
    for (const loc of sizes) {
      const site = new Site();
      site.archetype = kind as ArchetypeName;
      site.seed = 12;
      site.setMetrics({
        modules: [40, 25, 15, 10, 6, 4].map((share, i) => {
          const lines = loc * share / 100;
          return { name: `folder${i}`, loc: lines, files: Math.max(1, Math.round(lines / 150)) };
        }),
        failingTests: 0,
      });
      site.settle();
      frames.push(site.render());
    }
  }
} finally {
  await close();
}

const cellWidth = Math.max(...frames.map((f) => f.width)) + 12;
const cellHeight = Math.max(...frames.map((f) => f.height)) + 22;
const width = cellWidth * sizes.length;
const height = cellHeight * kinds.length;
const rgb = new Uint8Array(width * height * 3);
const sky = [191, 217, 232];
for (let i = 0; i < rgb.length; i++) rgb[i] = sky[i % 3];

const glyphs: Record<string, string> = {
  ' ': '00000', '0': '75557', '1': '26227',
  A: '25755', B: '65656', C: '74447', D: '65556', E: '74647', F: '74644',
  G: '74557', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447',
  M: '57755', N: '57655', O: '25552', P: '65644', Q: '25573', R: '65655',
  S: '74316', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255',
  Y: '55222', Z: '71247',
};
frames.forEach((frame, i) => {
  const col = i % sizes.length;
  const left = col * cellWidth + Math.floor((cellWidth - frame.width) / 2);
  const bottom = (Math.floor(i / sizes.length) + 1) * cellHeight - 14;
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const from = (y * frame.width + x) * 4;
      const to = ((bottom - frame.height + y) * width + left + x) * 3;
      const alpha = frame.data[from + 3] / 255;
      for (let k = 0; k < 3; k++) rgb[to + k] = Math.round(frame.data[from + k] * alpha + sky[k] * (1 - alpha));
    }
  }
  const label = col === 0 ? `${kinds[Math.floor(i / sizes.length)].toUpperCase()}  ${labels[col]}` : labels[col];
  const start = col * cellWidth + Math.floor((cellWidth - 4 * label.length) / 2);
  for (const [j, char] of [...label].entries()) {
    for (const [y, row] of [...glyphs[char]].entries()) {
      for (let x = 0; x < 3; x++) {
        if (!(Number(row) & (4 >> x))) continue;
        const to = ((bottom + 2 + y) * width + start + 4 * j + x) * 3;
        rgb.fill(45, to, to + 3);
      }
    }
  }
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(width, height, rgb, 1));
console.log(`${out}: ${kinds.join(', ')}`);
