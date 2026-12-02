// The gallery: the same code drawn for different projects, to judge how much
// a project's fingerprint changes its building.

import { strHash } from '../engine/hash';
import { ARCHETYPES } from '../site/arch';
import type { ArchetypeId } from '../site/archetype';
import type { ModuleMetrics } from '../site/model';
import { Site } from '../site/site';
import { blit } from '../ui/loop';

const ROWS: { type: ArchetypeId; height: number; modules: ModuleMetrics[] }[] = [
  {
    type: 'tower',
    height: 330,
    modules: [
      { name: 'src', files: 30, loc: 5200 },
      { name: 'ui', files: 14, loc: 2300 },
      { name: 'api', files: 10, loc: 1500 },
      { name: 'tests', files: 12, loc: 1000 },
    ],
  },
  {
    type: 'cabin',
    height: 210,
    modules: [
      { name: 'src', files: 9, loc: 1400 },
      { name: 'tests', files: 4, loc: 420 },
      { name: 'scripts', files: 2, loc: 120 },
    ],
  },
  {
    type: 'factory',
    height: 210,
    modules: [
      { name: 'workers', files: 12, loc: 2200 },
      { name: 'api', files: 8, loc: 1100 },
      { name: 'queue', files: 5, loc: 600 },
    ],
  },
  {
    type: 'prefab',
    height: 180,
    modules: [
      { name: 'scripts', files: 3, loc: 260 },
      { name: 'tools', files: 2, loc: 110 },
    ],
  },
  {
    type: 'castle',
    height: 260,
    modules: [
      { name: 'game', files: 16, loc: 2600 },
      { name: 'engine', files: 8, loc: 2200 },
      { name: 'levels', files: 6, loc: 900 },
      { name: 'tests', files: 5, loc: 500 },
    ],
  },
  {
    type: 'library',
    height: 220,
    modules: [
      { name: 'src', files: 14, loc: 2400 },
      { name: 'docs', files: 6, loc: 700 },
      { name: 'tests', files: 8, loc: 900 },
    ],
  },
  {
    type: 'datacenter',
    height: 220,
    modules: [
      { name: 'models', files: 12, loc: 2600 },
      { name: 'data', files: 9, loc: 1300 },
      { name: 'training', files: 6, loc: 800 },
      { name: 'eval', files: 4, loc: 400 },
    ],
  },
  {
    type: 'lighthouse',
    height: 300,
    modules: [
      { name: 'src', files: 7, loc: 1500 },
      { name: 'cmd', files: 3, loc: 300 },
    ],
  },
  {
    type: 'pagoda',
    height: 300,
    modules: [
      { name: 'lessons', files: 12, loc: 2400 },
      { name: 'exercises', files: 8, loc: 900 },
      { name: 'notes', files: 4, loc: 400 },
    ],
  },
  {
    type: 'windmill',
    height: 260,
    modules: [
      { name: 'jobs', files: 9, loc: 1500 },
      { name: 'lib', files: 5, loc: 600 },
    ],
  },
  {
    type: 'dam',
    height: 240,
    modules: [
      { name: 'storage', files: 14, loc: 1900 },
      { name: 'index', files: 7, loc: 900 },
      { name: 'wal', files: 4, loc: 500 },
    ],
  },
  {
    type: 'bridge',
    height: 240,
    modules: [
      { name: 'gateway', files: 9, loc: 1300 },
      { name: 'adapters', files: 12, loc: 1000 },
      { name: 'client', files: 5, loc: 500 },
    ],
  },
  {
    type: 'market',
    height: 230,
    modules: [
      { name: 'shop', files: 12, loc: 1500 },
      { name: 'cart', files: 7, loc: 900 },
      { name: 'orders', files: 5, loc: 600 },
    ],
  },
  {
    type: 'observatory',
    height: 250,
    modules: [
      { name: 'search', files: 10, loc: 1300 },
      { name: 'index', files: 7, loc: 700 },
      { name: 'query', files: 4, loc: 400 },
    ],
  },
  {
    type: 'launchpad',
    height: 280,
    modules: [
      { name: 'deploy', files: 8, loc: 1700 },
      { name: 'checks', files: 6, loc: 700 },
      { name: 'cli', files: 4, loc: 400 },
    ],
  },
  {
    type: 'theater',
    height: 250,
    modules: [
      { name: 'player', files: 12, loc: 1900 },
      { name: 'library', files: 6, loc: 900 },
      { name: 'effects', files: 5, loc: 500 },
    ],
  },
  {
    type: 'funfair',
    height: 280,
    modules: [
      { name: 'toys', files: 12, loc: 1700 },
      { name: 'sounds', files: 5, loc: 700 },
      { name: 'jokes', files: 4, loc: 400 },
    ],
  },
  {
    type: 'station',
    height: 250,
    modules: [
      { name: 'routing', files: 12, loc: 1700 },
      { name: 'tickets', files: 6, loc: 700 },
      { name: 'dispatch', files: 5, loc: 500 },
      { name: 'signals', files: 4, loc: 400 },
    ],
  },
  {
    type: 'robot',
    height: 260,
    modules: [
      { name: 'agent', files: 16, loc: 2400 },
      { name: 'tools', files: 9, loc: 1100 },
      { name: 'memory', files: 7, loc: 850 },
    ],
  },
  {
    type: 'greenhouse',
    height: 260,
    modules: [
      { name: 'conservatory', files: 14, loc: 2200 },
      { name: 'nursery', files: 9, loc: 1100 },
      { name: 'pondhouse', files: 7, loc: 800 },
    ],
  },
  {
    type: 'airship',
    height: 260,
    modules: [
      { name: 'dispatch', files: 14, loc: 1850 },
      { name: 'hangar', files: 9, loc: 920 },
      { name: 'post', files: 7, loc: 640 },
    ],
  },
  {
    type: 'harbor',
    height: 260,
    modules: [
      { name: 'registry', files: 18, loc: 2400 },
      { name: 'scheduler', files: 14, loc: 1650 },
      { name: 'transfer', files: 11, loc: 1200 },
    ],
  },
  {
    type: 'volcano',
    height: 260,
    modules: [
      { name: 'solver', files: 16, loc: 2100 },
      { name: 'kernels', files: 9, loc: 1100 },
      { name: 'mesh', files: 7, loc: 800 },
    ],
  },
  {
    type: 'clocktower',
    height: 300,
    modules: [
      { name: 'scheduler', files: 24, loc: 3400 },
      { name: 'jobs', files: 8, loc: 640 },
      { name: 'calendar', files: 6, loc: 430 },
      { name: 'reminders', files: 4, loc: 280 },
    ],
  },
  {
    type: 'mine',
    height: 260,
    modules: [
      { name: 'extract', files: 18, loc: 2450 },
      { name: 'parse', files: 10, loc: 1100 },
      { name: 'transform', files: 8, loc: 760 },
      { name: 'load', files: 6, loc: 520 },
    ],
  },
  {
    type: 'treehouse',
    height: 280,
    modules: [
      { name: 'village', files: 15, loc: 1800 },
      { name: 'forum', files: 8, loc: 900 },
      { name: 'garden', files: 5, loc: 500 },
      { name: 'workshop', files: 4, loc: 320 },
    ],
  },
  {
    type: 'pyramid',
    height: 260,
    modules: [
      { name: 'legacy', files: 20, loc: 2700 },
      { name: 'migrations', files: 11, loc: 1500 },
      { name: 'archive', files: 8, loc: 900 },
      { name: 'emulator', files: 6, loc: 600 },
    ],
  },
  {
    type: 'jukebox',
    height: 260,
    modules: [
      { name: 'player', files: 16, loc: 2400 },
      { name: 'speakers', files: 9, loc: 1100 },
      { name: 'keys', files: 6, loc: 600 },
      { name: 'beats', files: 5, loc: 400 },
    ],
  },
];

const NAMES = [
  'atlas', 'billing', 'cosmos', 'dune', 'ember', 'fjord', 'garnet', 'harbor', 'iris', 'juniper',
  'kestrel', 'lumen', 'mosaic', 'nimbus', 'orchard', 'pilot', 'quartz', 'relay', 'saffron', 'tundra',
  'umbra', 'vertex', 'willow', 'xenon', 'yonder', 'zephyr', 'anchor', 'beacon', 'cinder', 'drift',
];

/** One finished building for a project of this name. */
function build(type: ArchetypeId, modules: ModuleMetrics[], name: string): ImageData {
  const site = new Site();
  site.archetype = type;
  site.seed = strHash(name);
  site.setMetrics({ modules: modules.map((m) => ({ ...m })), failingTests: 0 });
  site.settle();
  const frame = site.render();
  // The site reuses its buffer, so keep a copy.
  return new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
}

function same(a: ImageData, b: ImageData): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) return false;
  return true;
}

// ?only=tower shows one kind of building, larger, three to a row.
const only = new URLSearchParams(location.search).get('only');
let offset = 0;

function show(): void {
  const rows = document.getElementById('rows') as HTMLElement;
  rows.replaceChildren();
  const names = Array.from({ length: 6 }, (_, i) => NAMES[(offset + i) % NAMES.length]);
  let distinct = 0;
  let pairs = 0;
  let repeatable = true;

  for (const row of ROWS) {
    if (only !== null && row.type !== only) continue;
    const title = document.createElement('h2');
    const lines = row.modules.reduce((n, m) => n + m.loc, 0);
    title.textContent = `${ARCHETYPES[row.type].label}: ${lines.toLocaleString('en-US')} lines in ${row.modules.length} folders, six projects`;
    const grid = document.createElement('div');
    grid.className = 'row';
    if (only !== null) grid.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
    rows.append(title, grid);

    const frames = names.map((name) => build(row.type, row.modules, name));
    // The same project, drawn a second time, must come out pixel for pixel the same.
    if (!same(frames[0], build(row.type, row.modules, names[0]))) repeatable = false;
    for (let i = 0; i < frames.length; i++) {
      for (let j = i + 1; j < frames.length; j++) {
        pairs++;
        if (!same(frames[i], frames[j])) distinct++;
      }
    }

    frames.forEach((frame, i) => {
      const figure = document.createElement('figure');
      const stage = document.createElement('div');
      stage.className = 'stage';
      stage.style.setProperty('--h', `${only === null ? row.height : row.height * 1.6}px`);
      const canvas = document.createElement('canvas');
      stage.append(canvas);
      const caption = document.createElement('figcaption');
      caption.innerHTML = `<b>${names[i]}</b>`;
      figure.append(stage, caption);
      grid.append(figure);
      blit(canvas, frame);
    });
  }

  const check = document.getElementById('check') as HTMLElement;
  check.textContent =
    `${distinct} of ${pairs} pairs differ · ` + (repeatable ? 'redrawing a project gives the same pixels' : 'NOT REPEATABLE');
  check.dataset.distinct = String(distinct);
  check.dataset.pairs = String(pairs);
  check.dataset.repeatable = String(repeatable);
}

(document.getElementById('shuffle') as HTMLElement).onclick = () => {
  offset = (offset + 6) % NAMES.length;
  show();
};
window.addEventListener('resize', show);
show();
