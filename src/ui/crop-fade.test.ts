import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composition, easeShot, wholeShot } from './camera.ts';
import { cropFade } from './crop-fade.ts';

const width = 100;
const height = 100;
const data = new Uint8ClampedArray(width * height * 4);
for (let y = 10; y < 90; y++) {
  for (let x = 10; x < 90; x++) data[(y * width + x) * 4 + 3] = 255;
}
const frame = { width, height, data };
const bounds = { x: 0, y: 0, width, height };
const clear = { left: 0, right: 0, top: 0, bottom: 0 };

test('only edges that cut through artwork fade', () => {
  assert.deepEqual(cropFade({ x: 20, y: 0, width: 75, height: 70 }, frame),
    { left: 1, right: 0, top: 0, bottom: 1 });
  assert.deepEqual(cropFade({ x: 5, y: 20, width: 65, height: 75 }, frame),
    { left: 0, right: 1, top: 1, bottom: 0 });
  assert.deepEqual(cropFade({ x: 10, y: 10, width: 80, height: 80 }, frame), clear);
  assert.deepEqual(cropFade({ x: 20, y: 20, width: 50, height: 50 }, frame),
    { left: 1, right: 1, top: 1, bottom: 1 });
});

test('artwork outside the crop does not fade a separate shape inside it', () => {
  const separated = data.slice();
  for (let y = 10; y < 90; y++) separated[(y * width + 50) * 4 + 3] = 0;
  assert.deepEqual(cropFade({ x: 0, y: 0, width: 50, height: 100 },
    { ...frame, data: separated }), clear);
});

test('the whole view stays clear at fractional and integer scales', () => {
  for (const size of [67, 200]) {
    const view = { width: size, height: size, dpr: 1 };
    const { source } = composition(bounds, view, wholeShot(bounds, view), true);
    assert.deepEqual(cropFade(source, frame), clear);
  }
});

test('fade strength eases in and out with a moving crop and stays in range', () => {
  const view = { width: 100, height: 100, dpr: 1 };
  const whole = wholeShot(bounds, view);
  const zoom = { x: 50, y: 50, scale: 2 };
  for (const [from, to, direction] of [[whole, zoom, 1], [zoom, whole, -1]] as const) {
    let last = direction === 1 ? 0 : 1;
    let intermediate = false;
    for (let step = 0; step <= 100; step++) {
      const { source } = composition(bounds, view, easeShot(from, to, step / 100), false);
      const { left } = cropFade(source, frame);
      assert.ok(left >= 0 && left <= 1 && (left - last) * direction >= 0);
      intermediate ||= left > 0 && left < 1;
      last = left;
    }
    assert.ok(intermediate);
    assert.equal(last, direction === 1 ? 1 : 0);
  }
});
