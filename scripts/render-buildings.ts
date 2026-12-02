// Draws a sheet of buildings into a PNG file, without a browser.
//
//   node scripts/render-buildings.ts                      docs/buildings.png: one of every kind
//   node scripts/render-buildings.ts out.png castle dam   these kinds, each in several states and sizes
//
// The first form also draws vscode/icon.png, the editor extension's icon.

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type ArchetypeName, KIND_NAMES, type Style } from '../src/site/catalog.ts';
import { icon, sheet } from './png.ts';
import { loadSite } from './site-node.ts';

interface Shot {
  kind: ArchetypeName;
  seed: number;
  /** Lines of code in each folder. */
  folders: number[];
  style?: Style;
  failing?: number;
  active?: boolean;
  /** Seconds of building to watch from an empty plot. Finished when left out. */
  after?: number;
}

/** One building of each kind, each with a project that suits it. */
const SHOWCASE: Record<ArchetypeName, Omit<Shot, 'kind'>> = {
  tower: { seed: 4, folders: [3600, 1700, 1000] },
  cabin: { seed: 11, folders: [1400, 700, 300] },
  factory: { seed: 3, folders: [2200, 1100, 600] },
  prefab: { seed: 5, folders: [500, 260] },
  castle: { seed: 21, folders: [2600, 2200, 900] },
  library: { seed: 8, folders: [1600, 900, 400] },
  datacenter: { seed: 2, folders: [2600, 1300, 600] },
  lighthouse: { seed: 6, folders: [1500, 500] },
  pagoda: { seed: 14, folders: [2000, 700, 300] },
  windmill: { seed: 9, folders: [1300, 500] },
  dam: { seed: 7, folders: [2600, 1300, 900] },
  bridge: { seed: 12, folders: [2600, 1300, 900] },
  market: { seed: 10, folders: [1600, 900, 600], active: true, style: { palette: 'red brick', awnings: 'mixed', roof: 'clock tower' } },
  observatory: { seed: 17, folders: [1300, 700, 400] },
  launchpad: { seed: 23, folders: [2400, 700, 400] },
  theater: { seed: 13, folders: [1900, 900, 500], active: true, style: { palette: 'midnight', neon: 'pink' } },
  funfair: { seed: 3, folders: [1900, 900, 500], active: true, style: { palette: 'classic', wheel: 'star', coaster: 'blue' } },
  station: { seed: 15, folders: [1900, 800, 600, 400], active: true, style: { palette: 'red brick', train: 'steam', roof: 'glass' } },
  robot: { seed: 2, folders: [1900, 900, 500], active: true, style: { palette: 'retro', eyes: 'cyan', head: 'box' } },
  greenhouse: { seed: 5, folders: [2400, 1100, 750, 500], active: true, style: { palette: 'forest green' } },
  airship: { seed: 5, folders: [1900, 900, 500], active: true, style: { palette: 'art deco limestone' } },
  harbor: { seed: 5, folders: [1900, 900, 500], active: true, style: { palette: 'harbor mix' } },
  volcano: { seed: 5, folders: [1900, 900, 500], active: true, style: { palette: 'basalt' } },
  clocktower: { seed: 12, folders: [3400, 640, 430, 280], active: true, style: { palette: 'limestone', dial: 'porcelain', top: 'open belfry' } },
  mine: { seed: 5, folders: [2450, 1100, 760, 520], active: true, style: { palette: 'granite', crystal: 'cyan', headframe: 'timber' } },
  treehouse: { seed: 5, folders: [1800, 900, 500, 320], active: true, style: { palette: 'oak', leaves: 'summer', lights: 'amber' } },
  pyramid: { seed: 12, folders: [2700, 1500, 900, 600], active: true, style: { palette: 'sandstone', glyphs: 'cyan', land: 'desert' } },
  jukebox: { seed: 5, folders: [2400, 1100, 600, 400], active: true, style: { palette: 'cherry', tubes: 'ice blue', record: 'tomato' } },
};

const ICON: Shot = { kind: 'tower', seed: 4, folders: [420] };

const MANY = [5200, 2300, 1500, 1000, 700];
const SOME = [1500, 900, 400];
const STUDY: Omit<Shot, 'kind'>[] = [
  { seed: 1, folders: SOME },
  { seed: 2, folders: SOME, active: true },
  { seed: 3, folders: MANY },
  { seed: 4, folders: MANY, active: true },
  { seed: 5, folders: [120] },
  { seed: 6, folders: SOME, failing: 3 },
  { seed: 7, folders: SOME, active: true, after: 7 },
  { seed: 8, folders: [90_000, 30_000, 20_000] },
];

const [file, ...named] = process.argv.slice(2);
const unknown = named.filter((name) => !(KIND_NAMES as readonly string[]).includes(name));
if (unknown.length > 0) {
  console.error(`No such kind: ${unknown.join(', ')}. The kinds are ${KIND_NAMES.join(', ')}.`);
  process.exit(1);
}
const shots: Shot[] =
  named.length > 0
    ? named.flatMap((kind) => STUDY.map((shot) => ({ kind: kind as ArchetypeName, ...shot })))
    : KIND_NAMES.map((kind) => ({ kind, ...SHOWCASE[kind] }));

const { Site, close } = await loadSite();
const draw = (shot: Shot): ImageData => {
  const site = new Site();
  site.archetype = shot.kind;
  site.seed = shot.seed;
  site.style = shot.style ?? {};
  site.agentActive = shot.active ?? false;
  site.setMetrics({
    modules: shot.folders.map((loc, i) => ({ name: `folder${i}`, files: Math.ceil(loc / 150), loc })),
    failingTests: shot.failing ?? 0,
  });
  if (shot.after === undefined) site.settle();
  for (let t = 0; t < (shot.after ?? 2); t += 0.1) site.update(0.1);
  return site.render();
};
const frames = shots.map(draw);
const badge = draw(ICON);
await close();

const out = resolve(file ?? 'docs/buildings.png');
writeFileSync(out, sheet(frames, named.length > 0 ? 4 : 5));
console.log(`${out}: ${frames.length} buildings`);
if (file === undefined) writeFileSync(resolve('vscode/icon.png'), icon(badge, 160));
