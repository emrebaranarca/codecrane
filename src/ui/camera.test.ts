import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SceneFocus, SceneRect } from '../site/site.ts';
import { Camera, CAMERA_TRAVEL, composition, easeShot, needsCamera, wholeShot, workShots } from './camera.ts';

const view = { width: 312, height: 288, dpr: 1 };
const focus: SceneFocus = {
  frame: { x: 0, y: 0, width: 202, height: 376 },
  work: { x: 42, y: 55, width: 86, height: 64 },
  yard: { x: 32, y: 306, width: 65, height: 38 },
  hook: { x: 18, y: 42, width: 9, height: 8 },
  completedFloors: 0,
  crackRevision: 0,
};

function contains(outer: SceneRect, inner: SceneRect): void {
  assert.ok(outer.x <= inner.x && outer.y <= inner.y);
  assert.ok(outer.x + outer.width + 1e-9 >= inner.x + inner.width);
  assert.ok(outer.y + outer.height + 1e-9 >= inner.y + inner.height);
}

test('a scene that fits stays whole, even after click and overview requests', () => {
  const castle = { ...focus, frame: { x: 0, y: 0, width: 110, height: 144 } };
  const camera = new Camera();
  assert.equal(needsCamera(castle.frame, view), false);
  camera.overview(0);
  camera.toggle(1000);
  for (const time of [0, 1500, 10000, 90000]) {
    const { shot, atRest } = camera.sample(time, castle, view, false);
    assert.equal(shot.scale, 2);
    assert.ok(atRest);
    assert.deepEqual(composition(castle.frame, view, shot, atRest).source, castle.frame);
  }
});

test('the overview fills a dense window and keeps whole pixels elsewhere', () => {
  const frame = { x: 0, y: 0, width: 238, height: 368 };
  const dense = { width: 544, height: 638, dpr: 2 };
  const whole = wholeShot(frame, dense);
  assert.equal(whole.scale, 638 / 368);
  const { source, dest } = composition(frame, dense, whole, true);
  contains(frame, source);
  assert.ok(Math.abs(dest.height - dense.height) < 1e-9 && Math.abs(dest.y) < 1e-9);
  assert.equal(wholeShot(frame, { ...dense, dpr: 1 }).scale, 1);
  const small = { x: 0, y: 0, width: 110, height: 144 };
  assert.equal(needsCamera(small, dense), false);
  assert.equal(wholeShot(small, dense).scale, 4);
});

test('a tall scene gets readable work crops containing separated work areas', () => {
  for (const dpr of [1, 1.25, 2]) {
    const deviceView = { width: view.width * dpr, height: view.height * dpr, dpr };
    assert.equal(needsCamera(focus.frame, deviceView), true);
    const shots = workShots(focus, deviceView);
    assert.equal(shots.length, 2);
    for (const [i, shot] of shots.entries()) {
      assert.ok(shot.scale / dpr >= 2);
      assert.ok(Number.isInteger(shot.scale));
      const { source } = composition(focus.frame, deviceView, shot, true);
      contains(focus.frame, source);
      contains(source, i === 0 ? focus.work : focus.yard);
      if (i === 0) contains(source, focus.hook!);
    }
  }
});

test('easing clamps its endpoints, advances monotonically and stays inside the frame', () => {
  const whole = wholeShot(focus.frame, view);
  for (const work of workShots(focus, view)) {
    assert.deepEqual(easeShot(whole, work, -1), whole);
    assert.deepEqual(easeShot(whole, work, 2), work);
    let previous = whole.scale;
    for (let step = 0; step <= 20; step++) {
      const shot = easeShot(whole, work, step / 20);
      assert.ok(shot.scale >= previous && shot.scale <= work.scale);
      previous = shot.scale;
      const { source, dest } = composition(focus.frame, view, shot, step === 0 || step === 20);
      contains(focus.frame, source);
      contains({ x: 0, y: 0, width: view.width, height: view.height }, dest);
    }
  }
});

test('opening, periodic overviews and clicks cut when motion is reduced', () => {
  const camera = new Camera();
  const whole = wholeShot(focus.frame, view);
  const [work] = workShots(focus, view);
  camera.overview(0);
  assert.deepEqual(camera.sample(0, focus, view, true), { shot: whole, atRest: true });
  assert.deepEqual(camera.sample(6000, focus, view, true), { shot: work, atRest: true });
  assert.deepEqual(camera.sample(45000, focus, view, true), { shot: whole, atRest: true });
  camera.toggle(45100);
  assert.deepEqual(camera.sample(45100, focus, view, true), { shot: work, atRest: true });
  camera.toggle(45200);
  assert.deepEqual(camera.sample(55200, focus, view, true), { shot: whole, atRest: true });
});

test('an overview cue reverses a zoom in place and the camera rests at the endpoint', () => {
  const camera = new Camera();
  camera.overview(0);
  camera.sample(0, focus, view, false);
  camera.sample(6000, focus, view, false);
  const time = 6000 + CAMERA_TRAVEL / 2;
  const midway = camera.sample(time, focus, view, false);
  assert.equal(midway.atRest, false);
  camera.overview(time);
  assert.deepEqual(camera.sample(time, focus, view, false), midway);
  assert.deepEqual(camera.sample(time + CAMERA_TRAVEL, focus, view, false), {
    shot: wholeShot(focus.frame, view), atRest: true,
  });
});
