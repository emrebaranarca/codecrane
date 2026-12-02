// Draws every kind of building and looks at the pixels.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { loadSite } from '../../scripts/site-node.ts';
import { type ArchetypeName, CATALOG, KIND_NAMES, type Style } from './catalog.ts';

interface Module {
  name: string;
  files: number;
  loc: number;
}

/** Projects of very different sizes and shapes. */
const PROJECTS: Record<string, Module[]> = {
  empty: [],
  script: [{ name: 'a', files: 1, loc: 30 }],
  two: [{ name: 'a', files: 3, loc: 400 }, { name: 'b', files: 1, loc: 60 }],
  app: [{ name: 'a', files: 9, loc: 1400 }, { name: 'b', files: 7, loc: 900 }, { name: 'c', files: 2, loc: 120 }],
  'six folders': [
    { name: 'a', files: 30, loc: 5200 },
    { name: 'b', files: 14, loc: 2300 },
    { name: 'c', files: 10, loc: 1500 },
    { name: 'd', files: 12, loc: 1000 },
    { name: 'e', files: 5, loc: 700 },
    { name: 'f', files: 3, loc: 200 },
  ],
  huge: [
    { name: 'a', files: 200, loc: 90_000 },
    { name: 'b', files: 80, loc: 30_000 },
    { name: 'c', files: 60, loc: 20_000 },
    { name: 'd', files: 40, loc: 9_000 },
    { name: 'e', files: 20, loc: 5_000 },
  ],
  'one long file': [{ name: 'a', files: 1, loc: 20_000 }],
};
/** Wider than this, and the picture drops to half size in the medium window on a 2x screen. */
const MAX_WIDTH = 264;

const copy = (modules: Module[]): Module[] => modules.map((m) => ({ ...m }));
const digest = (frame: ImageData): string =>
  `${frame.width}x${frame.height}:${createHash('sha1').update(frame.data).digest('hex')}`;

/** Painted pixels on the top, left and right edge: anything there has been cut off. */
function cutOff(f: ImageData): number {
  let n = 0;
  const painted = (x: number, y: number): void => {
    if (f.data[(y * f.width + x) * 4 + 3] !== 0) n++;
  };
  for (let x = 0; x < f.width; x++) painted(x, 0);
  for (let y = 0; y < f.height; y++) {
    painted(0, y);
    painted(f.width - 1, y);
  }
  return n;
}

describe('drawing', () => {
  let loaded: Awaited<ReturnType<typeof loadSite>>;
  before(async () => {
    loaded = await loadSite();
  });
  after(() => loaded.close());

  const make = (kind: ArchetypeName, project: string, seed = 7, failingTests = 0, style: Style = {}) => {
    const site = new loaded.Site();
    site.archetype = kind;
    site.seed = seed;
    site.style = style;
    site.setMetrics({ modules: copy(PROJECTS[project]), failingTests });
    return site;
  };
  const still = (...args: Parameters<typeof make>): ImageData => {
    const site = make(...args);
    site.settle();
    return site.render();
  };

  for (const kind of ['tower', 'castle', 'dam', 'bridge'] as const) {
    test(`${kind}: a project that grows widens its building step by step`, () => {
      const site = make(kind, 'two');
      site.settle();
      const widths = [site.render().width];
      site.setMetrics({ modules: copy(PROJECTS['six folders']), failingTests: 0 });
      for (let k = 0; k < 400 && (k === 0 || site.busy); k++) {
        site.update(0.25);
        widths.push(site.render().width);
      }
      assert.equal(site.busy, false);
      assert.equal(widths.at(-1), still(kind, 'six folders').width);
      assert.ok(new Set(widths).size >= 4, `only ${new Set(widths).size} sizes on the way`);
      site.setMetrics({ modules: copy(PROJECTS.two), failingTests: 0 });
      for (let k = 0; k < 400 && (k === 0 || site.busy); k++) site.update(0.25);
      assert.equal(site.render().width, widths[0]);
    });
  }

  for (const kind of KIND_NAMES) {
    test(`${kind}: fits its picture at every size, while building, working and coming down`, () => {
      for (const project of Object.keys(PROJECTS)) {
        for (const seed of [1, 22, 333, 4444]) {
          const site = make(kind, project, seed, seed % 7);
          site.speed = 12;
          const look = (when: string): void => {
            const frame = site.render();
            const where = `${kind}, ${project}, seed ${seed}, ${when}`;
            assert.equal(cutOff(frame), 0, `${where}: something is cut off`);
            assert.ok(frame.width <= MAX_WIDTH, `${where}: ${frame.width} pixels wide`);
          };
          for (let k = 0; k < 8; k++) {
            site.update(0.4);
            look('going up');
          }
          site.settle();
          site.agentActive = true;
          for (let k = 0; k < 3; k++) {
            site.update(0.37);
            look('at work');
          }
          site.setMetrics({
            modules: copy(PROJECTS[project]).map((m, i) => (i === seed % 3 ? { ...m, loc: 0 } : { ...m, loc: Math.ceil(m.loc / 3) })),
            failingTests: 9,
          });
          for (let k = 0; k < 8; k++) {
            site.update(0.6);
            look('coming down');
          }
        }
      }
    });

    test(`${kind}: the same project gives the same pixels, another project others`, () => {
      assert.equal(digest(still(kind, 'app', 5)), digest(still(kind, 'app', 5)));
      const seen = new Set<string>();
      for (let seed = 1; seed <= 12; seed++) seen.add(digest(still(kind, 'app', seed * 7919)));
      assert.equal(seen.size, 12);
    });

    test(`${kind}: every choice that can be made by name shows`, () => {
      for (const [field, { options }] of Object.entries(CATALOG[kind])) {
        const seen = new Map<string, string>();
        for (const { name } of options as readonly { name: string }[]) {
          const picture = digest(still(kind, 'app', 5, 0, { [field]: name }));
          assert.equal(seen.get(picture), undefined, `${field}: ${name} looks like ${seen.get(picture)}`);
          seen.set(picture, name);
        }
      }
    });

    test(`${kind}: failing tests show as cracks`, () => {
      for (const seed of [1, 2, 3]) {
        assert.notEqual(digest(still(kind, 'app', seed, 1)), digest(still(kind, 'app', seed, 0)));
        assert.notEqual(digest(still(kind, 'app', seed, 4)), digest(still(kind, 'app', seed, 1)));
      }
    });
  }
});
