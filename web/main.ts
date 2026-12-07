// The public page. The building in the hero is drawn by the same renderer the
// floating window uses, fed by a made-up project that an agent keeps writing.

import { glyphs } from '../src/core/export/font';
import type { ArchetypeId } from '../src/site/archetype';
import { CATALOG, KINDS, KIND_NAMES } from '../src/site/catalog';
import { floorProgress, floorsFor, linesForFloor, type ModuleMetrics } from '../src/site/model';
import { Site } from '../src/site/site';
import { blit, startLoop } from '../src/ui/loop';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const rand = (a: number, b: number): number => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T>(list: readonly T[]): T => list[rand(0, list.length - 1)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const number = (n: number): string => n.toLocaleString('en-US');

/** Draw text in the three-by-five pixel letters the snapshots are captioned with. */
function pixels(canvas: HTMLCanvasElement, lines: string[], color: string): void {
  canvas.width = Math.max(1, ...lines.map((line) => line.length * 4 - 1));
  canvas.height = lines.length * 7 - 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = color;
  for (const [row, line] of lines.entries()) {
    for (const [i, letter] of [...line].entries()) {
      for (const [y, bits] of [...(glyphs[letter] ?? glyphs['?'])].entries()) {
        for (let x = 0; x < 3; x++) {
          if (Number(bits) & (4 >> x)) ctx.fillRect(i * 4 + x, row * 7 + y, 1, 1);
        }
      }
    }
  }
}

function pixelHeading(heading: HTMLElement): void {
  const canvas = document.createElement('canvas');
  pixels(canvas, (heading.dataset.lines ?? '').split('|'), getComputedStyle(heading).color);
  canvas.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'sr';
  text.textContent = heading.textContent;
  heading.replaceChildren(canvas, text);
}

/** A counter in pixel digits, with the number as its accessible name. */
function pixelNumber(id: string, value: number): void {
  const canvas = el<HTMLCanvasElement>(id);
  const text = number(value);
  if (canvas.getAttribute('aria-label') === text) return;
  pixels(canvas, [text], '#f6ecdf');
  canvas.setAttribute('aria-label', text);
}

/** What the agent in the hero writes: a file per folder, and a few of its lines. */
const WORK: Record<string, { file: string; code: string[] }[]> = {
  src: [
    { file: 'src/billing/invoice.ts', code: ['export function totalFor(order: Order) {', '  return order.items.reduce(addLine, 0);', '}'] },
    { file: 'src/search/index.ts', code: ['export async function search(query: string) {', '  const hits = await store.match(tokens(query));', '  return rank(hits).slice(0, 20);'] },
    { file: 'src/auth/session.ts', code: ['export function refresh(session: Session) {', '  if (expired(session)) return signOut();', '  return extend(session, HOUR);'] },
  ],
  tests: [
    { file: 'tests/invoice.test.ts', code: ["test('adds tax once per line', () => {", '  expect(totalFor(order)).toBe(118);', '});'] },
    { file: 'tests/search.test.ts', code: ["test('ranks exact matches first', async () => {", "  expect((await search('crane'))[0].id).toBe(7);", '});'] },
  ],
  api: [{ file: 'api/routes/orders.ts', code: ["router.post('/orders', async (req, res) => {", '  const order = await place(req.body);', '  res.status(201).json(order);'] }],
  ui: [{ file: 'ui/Cart.tsx', code: ['export function Cart({ items }: Props) {', '  const total = useTotal(items);', '  return <Summary total={total} />;'] }],
  docs: [{ file: 'docs/getting-started.md', code: ['## Install', 'Run the installer, then open the app.', ''] }],
  scripts: [{ file: 'scripts/release.ts', code: ['const version = bump(read(manifest));', 'await tag(version);', 'await publish();'] }],
  cli: [{ file: 'cli/main.ts', code: ['const command = parse(process.argv.slice(2));', 'await run(command);', ''] }],
};
const FOLDERS = Object.keys(WORK);
/** Past this the made-up project starts over, so the page never stops building. */
const RESTART_AT = 40_000;
const KEEP = 6;

let site = new Site();
let modules: ModuleMetrics[] = [];
let failing = 0;
let auto = !reduced.matches;
let nextAuto = 0;
let typing = 0;
let turn = 0;

const total = (): number => modules.reduce((sum, module) => sum + module.loc, 0);
const largest = (): ModuleMetrics => modules.reduce((a, b) => (b.loc > a.loc ? b : a));

/** Add an entry to the agent's session: what it did, a few lines of it, and what the site does about it. */
function say(kind: 'plus' | 'minus' | 'fail' | 'pass', tool: string, path: string, delta: string, code: string[], then: string): void {
  const log = el('log');
  const item = document.createElement('li');
  item.className = kind;
  const head = document.createElement('div');
  head.className = 'head';
  for (const [name, text] of [['tool', tool], ['path', path], ['delta', delta]]) {
    const span = document.createElement('span');
    span.className = name;
    span.textContent = text;
    head.append(span);
  }
  const pre = document.createElement('pre');
  const after = document.createElement('p');
  after.className = 'then';
  after.innerHTML = then;
  item.append(head, pre, after);
  log.append(item);
  while (log.children.length > KEEP) log.firstElementChild?.remove();

  const sign = kind === 'plus' ? '+ ' : kind === 'minus' ? '- ' : '  ';
  const lines = code.filter(Boolean).map((line) => sign + line);
  clearInterval(typing);
  if (reduced.matches) {
    pre.textContent = lines.join('\n');
    return;
  }
  after.hidden = true;
  let shown = 0;
  typing = window.setInterval(() => {
    shown += 1;
    pre.textContent = lines.slice(0, shown).join('\n');
    if (shown >= lines.length) {
      clearInterval(typing);
      after.hidden = false;
    }
  }, 160);
}

function push(): void {
  site.setMetrics({ modules: modules.map((module) => ({ ...module })), failingTests: failing });
  const floors = Math.max(0, ...site.floors().map((floor) => floor.target));
  pixelNumber('lines', total());
  pixelNumber('floors', floors);
  el('break').textContent = failing ? 'Fix the tests' : 'Break a test';
  const main = largest();
  const next = floorsFor(main.loc) + 1;
  const left = Math.max(1, linesForFloor(next) - main.loc);
  el('meter').style.width = `${Math.round(floorProgress(main.loc) * 100)}%`;
  el('next').textContent = `${number(left)} more ${left === 1 ? 'line' : 'lines'} in ${main.name}/ and the next floor goes up.`;
}

function start(kind: ArchetypeId, seed: number): void {
  site = new Site();
  site.archetype = kind;
  site.seed = seed;
  modules = [
    { name: 'src', files: 3, loc: rand(160, 260) },
    { name: 'tests', files: 1, loc: rand(40, 80) },
  ];
  failing = 0;
  el('log').replaceChildren();
  push();
  site.settle();
  el<HTMLSelectElement>('kind').value = kind;
  el('fits').textContent = `${KINDS[kind].label}: for ${KINDS[kind].fits}.`;
  drawStages();
  drawTwins();
  drawSide();
}

function write(): void {
  if (total() > RESTART_AT) return start(site.archetype, site.seed);
  const free = FOLDERS.find((name) => !modules.some((module) => module.name === name));
  let module: ModuleMetrics;
  let added: number;
  const before = Math.max(0, ...site.floors().map((floor) => floor.target));
  if (free && total() > 1500 && Math.random() < 0.14) {
    added = rand(120, 320);
    module = { name: free, files: rand(1, 3), loc: added };
    modules.push(module);
  } else {
    // Most of the work lands in the main folder, so its floors are the ones to watch.
    module = Math.random() < 0.65 ? largest() : pick(modules);
    // Bursts grow with the project, so a large one still visibly moves.
    added = rand(60, 180) + Math.round(total() * 0.06);
    module.loc += added;
    if (Math.random() < 0.4) module.files += 1;
  }
  push();
  const after = Math.max(0, ...site.floors().map((floor) => floor.target));
  const work = WORK[module.name][turn++ % WORK[module.name].length];
  const then = after > before
    ? `<b>Floor ${after} is going up.</b>`
    : modules.length > 1 && module.loc === added ? `<b>A new wing for ${module.name}/.</b>` : 'Scaffolding climbs towards the next floor.';
  say('plus', 'Write', work.file, `+${number(added)} lines`, work.code, then);
}

function remove(): void {
  const large = modules.filter((module) => module.loc > 200);
  if (large.length === 0) return;
  const module = large.reduce((a, b) => (b.loc > a.loc ? b : a));
  const removed = Math.round(module.loc * 0.4);
  module.loc -= removed;
  push();
  const work = pick(WORK[module.name]);
  say('minus', 'Delete', work.file, `-${number(removed)} lines`, work.code, '<b>The crane takes floors back down.</b>');
}

function tests(): void {
  failing = failing ? 0 : 3;
  push();
  if (failing) say('fail', 'Run', 'npm test', '3 failed', ['FAIL tests/invoice.test.ts', '  expected 118, received 136'], '<b>A crack runs down the facade.</b>');
  else say('pass', 'Run', 'npm test', 'all passed', ['PASS tests/invoice.test.ts'], '<b>The wall is repaired.</b>');
}

/** The hero's project at four sizes, all at one scale so the growth is plain to see. */
const STAGES = [
  { lines: 300, note: 'The first afternoon.' },
  { lines: 2_500, note: 'It does something.' },
  { lines: 9_000, note: 'People use it. A yard appears.' },
  { lines: 32_000, note: 'A compound of its own.' },
];
interface Still { canvas: HTMLCanvasElement; frame: ImageData }
let stageFrames: Still[] = [];
let twinFrames: Still[] = [];

/** A finished building of the hero's kind for a made-up project of this many lines. */
function still(seed: number, lines: number, kind: ArchetypeId = site.archetype): ImageData {
  const site0 = new Site();
  site0.archetype = kind;
  site0.seed = seed;
  const share = lines < 1000 ? [['src', 0.8], ['tests', 0.2]] as const
    : [['src', 0.55], ['tests', 0.15], ['api', 0.18], ['ui', 0.12]] as const;
  site0.setMetrics({
    modules: share.map(([name, part]) => ({ name, loc: Math.round(lines * part), files: Math.max(1, Math.round(lines * part / 110)) })),
    failingTests: 0,
  });
  site0.settle();
  const frame = site0.render();
  // Keep a copy: the renderer reuses its buffer.
  return new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
}

/** A figure with an empty canvas standing on the bottom of its box. */
function figure(label: string): { figure: HTMLElement; canvas: HTMLCanvasElement } {
  const figure = document.createElement('figure');
  const box = document.createElement('div');
  box.className = 'box';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  box.append(canvas);
  figure.append(box);
  return { figure, canvas };
}

/** Show a row of stills at one shared scale, so their sizes can be compared. */
function fit(stills: Still[]): void {
  if (stills.length === 0) return;
  const dpr = window.devicePixelRatio || 1;
  const room = Math.min(...stills.map(({ canvas, frame }) => {
    const box = canvas.parentElement!;
    return Math.min(box.clientWidth / frame.width, box.clientHeight / frame.height);
  }));
  const scale = room * dpr >= 1 ? Math.floor(room * dpr) / dpr : room;
  for (const { canvas, frame } of stills) {
    canvas.width = frame.width;
    canvas.height = frame.height;
    canvas.getContext('2d')?.putImageData(frame, 0, 0);
    canvas.style.width = `${frame.width * scale}px`;
    canvas.style.height = `${frame.height * scale}px`;
  }
}

function drawStages(): void {
  const host = el('stages');
  if (host.children.length === 0) {
    for (const stage of STAGES) {
      const made = figure(`The building at ${number(stage.lines)} lines of code`);
      const caption = document.createElement('figcaption');
      caption.textContent = `${number(stage.lines)} lines`;
      const note = document.createElement('small');
      note.textContent = stage.note;
      caption.append(note);
      made.figure.append(caption);
      host.append(made.figure);
    }
  }
  const canvases = [...host.querySelectorAll('canvas')];
  stageFrames = STAGES.map((stage, i) => ({ canvas: canvases[i], frame: still(site.seed, stage.lines) }));
  fit(stageFrames);
}

/** Eight projects of the hero's kind with the same code in them. Only their fingerprints differ. */
const TWINS = 8;
function drawTwins(): void {
  const host = el('twins');
  if (host.children.length === 0) {
    for (let i = 0; i < TWINS; i++) host.append(figure('A building for another project of the same size').figure);
  }
  const canvases = [...host.querySelectorAll('canvas')];
  twinFrames = canvases.map((canvas) => ({ canvas, frame: still(rand(1, 2 ** 31), 2_500) }));
  fit(twinFrames);
  el('twins-kind').textContent = KINDS[site.archetype].label.toLowerCase();
}

/** How many buildings there are to get, counted from the catalog itself. */
function countDesigns(): void {
  const designs = (kind: keyof typeof CATALOG): number =>
    Object.values(CATALOG[kind] as Record<string, { options: readonly unknown[] }>).reduce((n, field) => n * field.options.length, 1);
  el('count-kinds').textContent = String(KIND_NAMES.length);
  el('count-designs').textContent = number(KIND_NAMES.reduce((sum, kind) => sum + designs(kind), 0));
}

/** Every kind of building with what it is for, each drawn when it scrolls into view. */
function drawCatalog(): void {
  const host = el('catalog');
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      seen.unobserve(entry.target);
      const canvas = entry.target.querySelector('canvas')!;
      const kind = (entry.target as HTMLElement).dataset.kind as ArchetypeId;
      const one = [{ canvas, frame: still(rand(1, 2 ** 31), 2_500, kind) }];
      fit(one);
      new ResizeObserver(() => fit(one)).observe(canvas.parentElement!);
    }
  }, { rootMargin: '300px' });
  for (const name of KIND_NAMES) {
    const made = figure(`${KINDS[name].label}, drawn for a project of 2,500 lines`);
    made.figure.dataset.kind = name;
    const caption = document.createElement('figcaption');
    const title = document.createElement('b');
    title.textContent = KINDS[name].label;
    const fits = document.createElement('span');
    fits.textContent = `For ${KINDS[name].fits}.`;
    const id = document.createElement('code');
    id.textContent = name;
    caption.append(title, fits, id);
    made.figure.append(caption);
    host.append(made.figure);
    seen.observe(made.figure);
  }
}

/** One kind of building at a thousand, ten thousand, a hundred thousand and a million lines. */
const SCALE = [
  { lines: 1_000, note: 'A weekend project: one building and its crane.' },
  { lines: 10_000, note: 'A real product. Every folder has its wing, and a yard has opened around them.' },
  { lines: 100_000, note: 'A company codebase. The building rises more slowly now, and a compound grows at its feet.' },
  { lines: 1_000_000, note: 'A small district.' },
];
const SCALE_KINDS: ArchetypeId[] = ['tower', 'castle', 'lighthouse', 'factory'];
let scaleFrames: Still[] = [];

function drawScale(kind: ArchetypeId): void {
  const host = el('scale');
  const canvases = [...host.querySelectorAll('canvas')];
  scaleFrames = SCALE.map((step, i) => ({ canvas: canvases[i], frame: still(7, step.lines, kind) }));
  fit(scaleFrames);
  for (const button of el('scale-pick').children) button.setAttribute('aria-pressed', String((button as HTMLElement).dataset.kind === kind));
}

function setUpScale(): void {
  const host = el('scale');
  for (const step of SCALE) {
    const made = figure(`The building at ${number(step.lines)} lines of code`);
    const caption = document.createElement('figcaption');
    caption.textContent = `${number(step.lines)} lines`;
    const note = document.createElement('small');
    note.textContent = step.note;
    caption.append(note);
    made.figure.append(caption);
    host.append(made.figure);
  }

  for (const kind of SCALE_KINDS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.kind = kind;
    button.textContent = KINDS[kind].label;
    button.setAttribute('aria-pressed', String(kind === SCALE_KINDS[0]));
    button.onclick = () => drawScale(kind);
    el('scale-pick').append(button);
  }
  // A million lines takes a moment to draw, so wait until it is about to be seen.
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    drawScale(SCALE_KINDS[0]);
  }, { rootMargin: '400px' });
  seen.observe(el('scale'));
  new ResizeObserver(() => fit(scaleFrames)).observe(el('scale'));
}

/** The building as the editor extension shows it, in the sketch of a side bar. */
let sideFrame: Still[] = [];
function drawSide(): void {
  sideFrame = [{ canvas: el<HTMLCanvasElement>('side'), frame: still(site.seed, 2_500) }];
  fit(sideFrame);
}
new ResizeObserver(() => fit(sideFrame)).observe(el('side').parentElement!);

new ResizeObserver(() => fit(stageFrames)).observe(el('stages'));
new ResizeObserver(() => fit(twinFrames)).observe(el('twins'));

for (const name of KIND_NAMES) {
  const option = document.createElement('option');
  option.value = name;
  option.textContent = KINDS[name].label;
  el('kind').append(option);
}
const manual = (action: () => void) => () => {
  action();
  // Leave room to watch what the click did before the agent writes again.
  nextAuto = performance.now() + 6000;
};
el('write').onclick = manual(write);
el('delete').onclick = manual(remove);
el('break').onclick = manual(tests);
el('another').onclick = manual(() => start(site.archetype, rand(1, 2 ** 31)));
el('kind').onchange = manual(() => {
  const kind = el<HTMLSelectElement>('kind').value as ArchetypeId;
  site.archetype = kind;
  site.style = {};
  el('fits').textContent = `${KINDS[kind].label}: for ${KINDS[kind].fits}.`;
  push();
  drawStages();
  drawTwins();
  drawSide();
});
const showAuto = (): void => {
  el('auto').setAttribute('aria-pressed', String(auto));
  el('session').classList.toggle('idle', !auto);
  el('doing').textContent = auto ? 'writing' : 'waiting for you';
};
el('auto').onclick = () => {
  auto = !auto;
  nextAuto = 0;
  showAuto();
};
showAuto();
el('more-twins').onclick = drawTwins;
countDesigns();
drawCatalog();
setUpScale();

for (const block of document.querySelectorAll<HTMLElement>('[data-copy]')) {
  const label = block.querySelector<HTMLElement>('[data-label]');
  block.onclick = async () => {
    await navigator.clipboard.writeText(block.dataset.copy ?? '');
    if (!label) return;
    label.textContent = 'Copied';
    setTimeout(() => (label.textContent = 'Copy'), 1500);
  };
}

for (const heading of document.querySelectorAll<HTMLElement>('[data-lines]')) pixelHeading(heading);
start(pick(KIND_NAMES), rand(1, 2 ** 31));
const stage = el<HTMLCanvasElement>('stage');
startLoop({
  site: () => site,
  onTick: (now) => {
    if (!auto || now < nextAuto) return;
    write();
    nextAuto = now + rand(2600, 4200);
  },
  onFrame: (frame) => blit(stage, frame),
});
