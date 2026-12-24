import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inpaint, maskFor } from './inpaint.ts';

const [width, height] = [120, 60];
const box = { x: 30, y: 20, width: 60, height: 16 };
function image(colour: (x: number, y: number) => number[]) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) pixels.set([...colour(i % width, Math.floor(i / width)), 255], i * 4);
  return pixels;
}
/** Hides the masked pixels behind white, as burned-in text would. */
function spoil(pixels: Uint8ClampedArray, mask: Uint8Array) {
  const copy = pixels.slice();
  mask.forEach((on, i) => on && copy.set([255, 255, 255, 255], i * 4));
  return copy;
}
const worst = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);

test('a flat colour comes back exactly', () => {
  const [mask, real] = [maskFor(box, width, height), image(() => [20, 90, 60])];
  const got = spoil(real, mask);
  inpaint(got, mask, width, height);
  assert.ok(worst(got, real) <= 1);
});

test('a gradient comes back closely', () => {
  const [mask, real] = [maskFor(box, width, height), image((x, y) => [40 + x, 60 + y, 90])];
  const got = spoil(real, mask);
  inpaint(got, mask, width, height);
  // OpenCV 5.0's INPAINT_TELEA is off by up to 18 on this same picture and box.
  assert.ok(worst(got, real) <= 18, `off by ${worst(got, real)}`);
});

test('only masked pixels change, and each is filled once', () => {
  const [mask, real] = [maskFor(box, width, height), image((x, y) => [(x * 37) % 255, (y * 91) % 255, (x * y) % 255])];
  const got = spoil(real, mask);
  const order = inpaint(got, mask, width, height);
  assert.equal(order.length, mask.reduce((n, on) => n + on, 0));
  assert.equal(new Set(order).size, order.length);
  mask.forEach((on, i) => on || assert.equal(got[i * 4], real[i * 4]));
});

test('it works inward: the first pixel filled is on the rim, the last is in the middle', () => {
  const mask = maskFor(box, width, height);
  const order = inpaint(image(() => [1, 2, 3]), mask, width, height);
  const [first, last] = [order[0], order.at(-1)!];
  assert.ok([1, -1, width, -width].some((step) => !mask[first + step]));
  assert.ok(Math.abs(Math.floor(last / width) - 28) <= 2);
});

test('a mask that touches the picture edge does not wrap around', () => {
  const mask = maskFor({ x: 0, y: 0, width: 40, height: 20 }, width, height);
  const real = image((x) => (x > 60 ? [250, 0, 0] : [0, 0, 250]));
  const got = spoil(real, mask);
  inpaint(got, mask, width, height);
  assert.ok(worst(got, real) <= 1);
});
