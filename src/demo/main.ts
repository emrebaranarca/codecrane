// Demo harness for the renderer. Fakes a project and an agent session so the
// building can be judged before the real scanner exists.

import { strHash } from '../engine/hash';
import type { ArchetypeId } from '../site/archetype';
import { CATALOG, KINDS, KIND_NAMES } from '../site/catalog';
import type { ModuleMetrics, ProjectMetrics } from '../site/model';
import { Site } from '../site/site';
import { blit, startLoop } from '../ui/loop';

interface Preset {
  type: ArchetypeId;
  modules: ModuleMetrics[];
}

const PRESETS: Record<string, Preset> = {
  script: { type: 'prefab', modules: [{ name: 'script', files: 1, loc: 90 }] },
  app: {
    type: 'cabin',
    modules: [
      { name: 'src', files: 9, loc: 1400 },
      { name: 'tests', files: 4, loc: 420 },
      { name: 'scripts', files: 2, loc: 120 },
    ],
  },
  service: {
    type: 'factory',
    modules: [
      { name: 'workers', files: 18, loc: 3200 },
      { name: 'api', files: 10, loc: 1500 },
      { name: 'queue', files: 5, loc: 700 },
      { name: 'tests', files: 8, loc: 900 },
    ],
  },
  big: {
    type: 'tower',
    modules: [
      { name: 'src', files: 42, loc: 9200 },
      { name: 'ui', files: 24, loc: 5100 },
      { name: 'api', files: 16, loc: 3600 },
      { name: 'tests', files: 20, loc: 2900 },
      { name: 'docs', files: 6, loc: 700 },
    ],
  },
};
const FOLDER_NAMES = ['tests', 'api', 'ui', 'docs', 'scripts', 'infra', 'cli'];

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const rand = (a: number, b: number): number => a + Math.floor(Math.random() * (b - a + 1));
const css = (c: number): string =>
  `rgb(${c & 255} ${(c >> 8) & 255} ${(c >> 16) & 255})`;

let site = new Site();
let project: ProjectMetrics = { modules: [], failingTests: 0 };
let auto = false;
let nextAuto = 0;

function press(group: string, on: HTMLElement | null): void {
  for (const b of document.querySelectorAll(`${group} button`)) b.setAttribute('aria-pressed', 'false');
  on?.setAttribute('aria-pressed', 'true');
}

function load(name: string): void {
  const preset = PRESETS[name];
  site = new Site();
  site.speed = currentSpeed();
  site.archetype = preset.type;
  site.seed = strHash(name);
  press('#type', document.querySelector<HTMLElement>(`#type [data-type="${preset.type}"]`));
  project = { modules: preset.modules.map((m) => ({ ...m })), failingTests: 0 };
  renderStyle();
  push();
}

/** One menu per thing that can be chosen for the current kind of building. */
function renderStyle(): void {
  const box = el('style');
  box.replaceChildren();
  const fields: Record<string, { options: readonly { name: string }[] }> = CATALOG[site.archetype];
  for (const [field, { options }] of Object.entries(fields)) {
    const label = document.createElement('label');
    label.textContent = field;
    const select = document.createElement('select');
    select.dataset.field = field;
    for (const name of ['auto', ...options.map((o) => o.name)]) {
      const option = document.createElement('option');
      option.value = name === 'auto' ? '' : name;
      option.textContent = name;
      select.append(option);
    }
    select.value = site.style[field] ?? '';
    select.onchange = () => {
      const next = { ...site.style };
      if (select.value === '') delete next[field];
      else next[field] = select.value;
      site.style = next;
      renderStats();
    };
    label.append(select);
    box.append(label);
  }
}

function push(): void {
  site.setMetrics({
    modules: project.modules.map((m) => ({ ...m })),
    failingTests: project.failingTests,
  });
  renderStats();
}

function currentSpeed(): number {
  const on = document.querySelector<HTMLElement>('#speed [aria-pressed="true"]');
  return Number(on?.dataset.speed ?? 1);
}

/** The agent writes a burst of code into one folder, sometimes as a new file. */
function writeCode(): void {
  const total = project.modules.reduce((n, m) => n + m.loc, 0);
  let pick = Math.random() * total;
  let target = project.modules[0];
  for (const m of project.modules) {
    pick -= m.loc;
    if (pick <= 0) {
      target = m;
      break;
    }
  }
  target.loc += rand(40, 220);
  if (Math.random() < 0.3) target.files += 1;
  push();
}

function addFolder(): void {
  const taken = new Set(project.modules.map((m) => m.name));
  const name = FOLDER_NAMES.find((n) => !taken.has(n));
  if (name === undefined) return;
  project.modules.push({ name, files: rand(1, 3), loc: rand(80, 260) });
  push();
}

function deleteCode(): void {
  const candidates = project.modules.filter((m) => m.loc > 60);
  if (candidates.length === 0) return;
  const m = candidates[rand(0, candidates.length - 1)];
  m.loc = Math.round(m.loc * 0.6);
  push();
}

function renderStats(): void {
  const walls = site.walls();
  const slots = new Map(site.floors().map((f, i) => [f.id, { i, floors: f.target }]));
  el('stats').innerHTML = project.modules
    .map((m) => {
      const slot = slots.get(m.name);
      const color = slot === undefined ? '#566c86' : css(walls[slot.i % walls.length]);
      const floors = slot === undefined ? '+' : slot.floors;
      return `<tr><td class="swatch" style="--c:${color}">${m.name}</td><td>${m.files}</td><td>${m.loc}</td><td>${floors}</td></tr>`;
    })
    .join('');
  el('tests').textContent =
    project.failingTests === 0
      ? 'All tests pass.'
      : `${project.failingTests} failing test${project.failingTests === 1 ? '' : 's'}: look for cracks.`;
}

el('write').onclick = writeCode;
el('module').onclick = addFolder;
el('delete').onclick = deleteCode;
el('break').onclick = () => {
  project.failingTests += 1;
  push();
};
el('fix').onclick = () => {
  project.failingTests = 0;
  push();
};
el('auto').onclick = () => {
  auto = !auto;
  el('auto').setAttribute('aria-pressed', String(auto));
  nextAuto = 0;
};
for (const b of document.querySelectorAll<HTMLElement>('#speed button')) {
  b.onclick = () => {
    press('#speed', b);
    site.speed = currentSpeed();
  };
}
// One button per kind of building, from the same list everything else reads.
for (const name of KIND_NAMES) {
  const b = document.createElement('button');
  b.dataset.type = name;
  b.textContent = KINDS[name].label;
  b.setAttribute('aria-pressed', 'false');
  (document.getElementById('type') as HTMLElement).append(b);
}
for (const b of document.querySelectorAll<HTMLElement>('#type button')) {
  b.onclick = () => {
    press('#type', b);
    site.archetype = b.dataset.type as ArchetypeId;
    // A style belongs to one kind of building, so start over for the new kind.
    site.style = {};
    renderStyle();
    renderStats();
  };
}
for (const b of document.querySelectorAll<HTMLElement>('[data-preset]')) {
  b.onclick = () => load(b.dataset.preset ?? 'app');
}

const main = el<HTMLCanvasElement>('main');
const mini = el<HTMLCanvasElement>('mini');
let frames = 0;

load('app');
startLoop({
  site: () => site,
  onTick: (now) => {
    if (!auto || now < nextAuto) return;
    const r = Math.random();
    if (r < 0.78) writeCode();
    else if (r < 0.86) addFolder();
    else if (r < 0.93) deleteCode();
    else if (project.failingTests > 0) el('fix').click();
    else el('break').click();
    nextAuto = now + rand(900, 3200) / Math.sqrt(site.speed);
  },
  onFrame: (frame, s) => {
    frames += 1;
    blit(main, frame);
    blit(mini, frame);
    el('status').innerHTML = s.busy ? '<b>building</b>' : 'idle';
    el('status').dataset.frames = String(frames);
  },
});
