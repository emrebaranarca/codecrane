import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { loadSite } from '../../scripts/site-node.ts';
import { KIND_NAMES, type ArchetypeName } from './catalog.ts';
import { annexCount, floorProgress, floorsFor, linesForFloor, settlementScale } from './model.ts';

let loaded: Awaited<ReturnType<typeof loadSite>>;
before(async () => { loaded = await loadSite(); });
after(() => loaded.close());

const metrics = (total: number) => ({
  modules: [40, 25, 15, 10, 6, 4].map((share, i) => {
    const loc = total * share / 100;
    return { name: `folder${i}`, loc, files: Math.max(1, Math.round(loc / 150)) };
  }),
  failingTests: 2,
});

function siteAt(kind: ArchetypeName, total: number, seed: number) {
  const site = new loaded.Site();
  site.archetype = kind;
  site.seed = seed;
  site.setMetrics(metrics(total));
  site.settle();
  return site;
}

function checkEdges(frame: ImageData): void {
  const { width, height, data } = frame;
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  assert.ok(width <= 264);
  for (let x = 0; x < width; x++) assert.equal(alpha(x, 0) | alpha(x, height - 1), 0);
  for (let y = 0; y < height; y++) assert.equal(alpha(0, y) | alpha(width - 1, y), 0);
}

test('settlement tiers follow total lines, with growth between thresholds', () => {
  const at = (lines: number) => settlementScale(lines, Math.round(lines / 150));
  assert.deepEqual([1_000, 10_000, 100_000, 1_000_000].map((lines) => Math.ceil(at(lines))), [0, 1, 2, 3]);
  assert.deepEqual([5_000, 30_000, 250_000, 1_000_000].map(at), [0, 1, 2, 3]);
  assert.ok(at(20_000) > at(10_000));
  assert.ok(at(200_000) > at(100_000));
  assert.ok(at(800_000) > at(400_000));
  assert.ok(at(100_000) > settlementScale(100_000, 1));
  const lots = (lines: number) => Math.floor(annexCount(at(lines), 18));
  assert.equal(lots(10_000), 3);
  assert.ok(lots(100_000) >= 8 && lots(100_000) <= 12);
  assert.ok(lots(1_000_000) >= lots(100_000) + 5);
});

test('small projects match pre-settlement pixels across all kinds', () => {
  const hash = createHash('sha256');
  for (const kind of KIND_NAMES) {
    for (const total of [1_000, 5_000]) {
      for (const seed of [12, 21]) {
        const frame = siteAt(kind, total, seed).render(0);
        hash.update(`${frame.width},${frame.height}:`).update(frame.data);
      }
    }
  }
  assert.equal(hash.digest('hex'), '9bffff325bb67aa6aa0d7fd821c56bc112d307a12dfdcdb459db1348eaf0bb48');
});

test('zero scaffold progress and no deliveries match the original renderer across all kinds', () => {
  const hash = createHash('sha256');
  for (const kind of KIND_NAMES) {
    for (const total of [500, 1_000, 5_000, 8_000, 100_000, 1_000_000]) {
      const frame = siteAt(kind, total, 12).render(0);
      hash.update(`${frame.width},${frame.height}:`).update(frame.data);
    }
  }
  assert.equal(hash.digest('hex'), '7c0189c9103d5bd2134437d59bec4f32f4d4fc37437056db0c2f76a96c42114e');
});

test('all kinds fit a settled district and reuse the same pixels for the same seed', () => {
  for (const kind of KIND_NAMES) {
    const site = siteAt(kind, 1_000_000, 12);
    const frame = site.render();
    checkEdges(frame);
    const saved = frame.data.slice();
    assert.deepEqual(site.render().data, saved, `${kind} layer reuse`);
    assert.deepEqual(siteAt(kind, 1_000_000, 12).render().data, saved, kind);
    assert.notDeepEqual(siteAt(kind, 1_000_000, 21).render().data, saved, kind);
  }
});

test('shrinking rebuilds the original plot after the district comes down', () => {
  for (const kind of ['castle', 'bridge', 'tower'] as const) {
    const site = siteAt(kind, 1_000_000, 12);
    site.speed = 12;
    site.setMetrics(metrics(1_000));
    const widths = new Set<number>();
    for (let i = 0; i < 300 && (i === 0 || site.busy); i++) {
      site.update(0.25);
      const frame = site.render();
      checkEdges(frame);
      widths.add(frame.width);
    }
    assert.equal(site.busy, false, kind);
    assert.ok(widths.size > 2, kind);
    const small = siteAt(kind, 1_000, 12);
    assert.deepEqual(site.floors(), small.floors());
    assert.equal(site.render().width, small.render().width);
  }
});

test('floor progress rises monotonically and resets at the next rounded floor', () => {
  for (const from of [1, 7, 24, 30, 31, 41, 53]) {
    const start = linesForFloor(from);
    const end = linesForFloor(from + 1);
    assert.equal(floorsFor(start), from);
    assert.equal(floorsFor(end - 1), from);
    assert.equal(floorProgress(start), 0);
    assert.equal(floorProgress(end), 0);
    let previous = 0;
    for (let loc = start + 1; loc < end; loc++) {
      const progress = floorProgress(loc);
      assert.ok(progress > previous && progress < 1);
      previous = progress;
    }
  }
});

test('a scaffold adds visible courses, and measuring fewer lines takes them down', () => {
  const site = new loaded.Site();
  const from = linesForFloor(12);
  const to = linesForFloor(13);
  const set = (progress: number): void => {
    site.setMetrics({
      modules: [{ name: 'src', files: 10, loc: Math.round(from + (to - from) * progress) }],
      failingTests: 0,
    });
  };
  set(0);
  site.settle();
  const baseline = site.render().data.slice();
  const paint = (progress: number) => {
    set(progress);
    assert.equal(site.busy, false);
    return site.render().data.slice();
  };
  const changed = (pixels: Uint8ClampedArray): number =>
    pixels.reduce((sum, channel, i) => sum + Number(channel !== baseline[i]), 0);
  const low = paint(0.2);
  assert.ok(changed(low) > 0);
  assert.ok(changed(paint(0.6)) > changed(low));
  assert.deepEqual(paint(0.2), low);
  assert.deepEqual(paint(0), baseline);
});

test('a full delivery yard fits even after all files are deleted', () => {
  for (const kind of KIND_NAMES) {
    const site = new loaded.Site();
    site.archetype = kind;
    site.setMetrics({ modules: [], failingTests: 0, sessionLines: 2_000 });
    site.settle();
    checkEdges(site.render());
  }
});

test('a capped cabin builds a widening scaffold, then uses an annex once its footprint is full', () => {
  const site = new loaded.Site();
  site.archetype = 'cabin';
  const set = (loc: number, files: number): void => {
    site.setMetrics({ modules: [{ name: 'src', loc, files }], failingTests: 0 });
    site.settle();
  };
  const assertScaffold = (): void => {
    const frame = site.render(0);
    const baseline = frame.data.slice();
    assert.notDeepEqual(site.render().data, baseline);
    const highestChangedRow = (progress: number): number => {
      const { data, width } = site.render(progress);
      const first = data.findIndex((channel, i) => channel !== baseline[i]);
      assert.ok(first >= 0);
      return Math.floor(first / (width * 4));
    };
    const footing = highestChangedRow(0.2);
    const firstLift = highestChangedRow(0.5);
    const secondLift = highestChangedRow(0.9);
    assert.ok(footing - firstLift >= 3, 'the first lift rises visibly above the footing');
    assert.ok(firstLift - secondLift >= 6, 'the second lift adds nearly another storey');
  };
  set(linesForFloor(5), 8);
  assert.equal(site.floors()[0].built, 4);
  assertScaffold();
  const oldWidth = site.render().width;
  set(linesForFloor(6), 8);
  assert.ok(site.render().width > oldWidth);
  const newWidth = site.render().width;
  const cleared = site.render(0).data.slice();
  assert.deepEqual(site.render().data, cleared);
  set(8_000, 54);
  assert.ok(site.render().width > newWidth);
  assertScaffold();
});

test('late scaffolds and a busy delivery yard fit every kind at small and district sizes', () => {
  for (const kind of KIND_NAMES) {
    for (const total of [500, 8_000, 1_000_000]) {
      const site = siteAt(kind, total, 12);
      site.setMetrics({ ...metrics(total), sessionLines: 1_500 });
      checkEdges(site.render(0.9));
    }
  }
});
