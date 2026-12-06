// The public page. The building in the hero is drawn by the same renderer the
// floating window uses, fed by a made-up project that keeps being written.

import { glyphs } from '../src/core/export/font';
import type { ArchetypeId } from '../src/site/archetype';
import { KINDS, KIND_NAMES } from '../src/site/catalog';
import type { ModuleMetrics } from '../src/site/model';
import { Site } from '../src/site/site';
import { blit, startLoop } from '../src/ui/loop';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const rand = (a: number, b: number): number => a + Math.floor(Math.random() * (b - a + 1));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

/** Set a heading in the three-by-five pixel letters the snapshots are captioned with. */
function pixelHeading(heading: HTMLElement): void {
  const lines = (heading.dataset.lines ?? '').split('|');
  const columns = Math.max(...lines.map((line) => line.length * 4 - 1));
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = lines.length * 7 - 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = getComputedStyle(heading).color;
  for (const [row, line] of lines.entries()) {
    for (const [i, letter] of [...line].entries()) {
      for (const [y, bits] of [...(glyphs[letter] ?? glyphs['?'])].entries()) {
        for (let x = 0; x < 3; x++) {
          if (Number(bits) & (4 >> x)) ctx.fillRect(i * 4 + x, row * 7 + y, 1, 1);
        }
      }
    }
  }
  canvas.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'sr';
  text.textContent = heading.textContent;
  heading.replaceChildren(canvas, text);
}

const FOLDERS = ['src', 'tests', 'api', 'ui', 'docs', 'scripts', 'cli'];
/** Past this the made-up project starts over, so the page never stops building. */
const RESTART_AT = 60_000;

let site = new Site();
let modules: ModuleMetrics[] = [];
let failing = 0;
let auto = !reduced.matches;
let nextAuto = 0;

const total = (): number => modules.reduce((sum, module) => sum + module.loc, 0);

function push(): void {
  site.setMetrics({ modules: modules.map((module) => ({ ...module })), failingTests: failing });
  const floors = Math.max(0, ...site.floors().map((floor) => floor.target));
  el('lines').textContent = total().toLocaleString('en-US');
  el('folders').textContent = String(modules.length);
  el('floors').textContent = String(floors);
  el('break').textContent = failing ? 'Fix the tests' : 'Break a test';
}

function start(kind: ArchetypeId, seed: number): void {
  site = new Site();
  site.archetype = kind;
  site.seed = seed;
  modules = [
    { name: 'src', files: 9, loc: rand(900, 1500) },
    { name: 'tests', files: 4, loc: rand(250, 450) },
  ];
  failing = 0;
  push();
  site.settle();
  el<HTMLSelectElement>('kind').value = kind;
}

function write(): void {
  if (total() > RESTART_AT) return start(site.archetype, site.seed);
  const free = FOLDERS.find((name) => !modules.some((module) => module.name === name));
  if (free && Math.random() < 0.12) {
    modules.push({ name: free, files: rand(1, 3), loc: rand(120, 320) });
  } else {
    const module = modules[rand(0, modules.length - 1)];
    // Bursts grow with the project, so a large one still visibly moves.
    module.loc += rand(120, 380) + Math.round(total() * 0.04);
    if (Math.random() < 0.3) module.files += 1;
  }
  push();
}

function remove(): void {
  const large = modules.filter((module) => module.loc > 200);
  if (large.length === 0) return;
  const module = large[rand(0, large.length - 1)];
  module.loc = Math.round(module.loc * 0.6);
  push();
}

for (const name of KIND_NAMES) {
  const option = document.createElement('option');
  option.value = name;
  option.textContent = KINDS[name].label;
  el('kind').append(option);
}
const manual = (action: () => void) => () => {
  action();
  // Leave room to watch what the click did before the page writes again.
  nextAuto = performance.now() + 6000;
};
el('write').onclick = manual(write);
el('delete').onclick = manual(remove);
el('break').onclick = manual(() => {
  failing = failing ? 0 : 3;
  push();
});
el('another').onclick = manual(() => start(site.archetype, rand(1, 2 ** 31)));
el('kind').onchange = manual(() => {
  const kind = el<HTMLSelectElement>('kind').value as ArchetypeId;
  site.archetype = kind;
  site.style = {};
  el('fits').textContent = `For ${KINDS[kind].fits}.`;
  push();
});
el('auto').onclick = () => {
  auto = !auto;
  el('auto').setAttribute('aria-pressed', String(auto));
  nextAuto = 0;
};
el('auto').setAttribute('aria-pressed', String(auto));

for (const block of document.querySelectorAll<HTMLElement>('[data-copy]')) {
  block.onclick = async () => {
    await navigator.clipboard.writeText(block.dataset.copy ?? '');
    block.dataset.copied = 'true';
    setTimeout(() => delete block.dataset.copied, 1500);
  };
}

for (const heading of document.querySelectorAll<HTMLElement>('[data-lines]')) pixelHeading(heading);
const first = KIND_NAMES[rand(0, KIND_NAMES.length - 1)];
start(first, rand(1, 2 ** 31));
el('fits').textContent = `For ${KINDS[first].fits}.`;
const stage = el<HTMLCanvasElement>('stage');
startLoop({
  site: () => site,
  onTick: (now) => {
    if (!auto || now < nextAuto) return;
    write();
    nextAuto = now + rand(1800, 3600);
  },
  onFrame: (frame) => blit(stage, frame),
});
