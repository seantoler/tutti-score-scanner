// pinch-zoom.test.mjs — looking closely at a page in the viewer (app/scanner/pinch-zoom.js): where the page goes under two
// fingers, and what the slider under it (zoom-slider.js) makes of a size. The touches themselves are tried in the apps (tools/phone-test.mjs, ios/App/AppTests/ScannerTest.swift).  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withinReach, movedTo, spreading } from '../../app/scanner/pinch-zoom.js';
import { shareOf, scaleAt, inWords } from '../../app/scanner/zoom-slider.js';

const page = { width: 360, height: 480 }, holder = { width: 360, height: 620 };
// Which spot of the paper (pixels of the whole page, from its middle) lies at a place of the holder.
const paperAt = (view, place) => ({ x: (place.x - view.x) / view.scale, y: (place.y - view.y) / view.scale });

test('what lies between the fingers stays there, however far they spread and wherever they go', () => {
  const view = { scale: 1.5, x: 40, y: -25 }, from = { x: 70, y: -110 }, to = { x: 20, y: 35 };
  const after = movedTo(view, from, to, 4);
  assert.equal(after.scale, 4);
  const before = paperAt(view, from), now = paperAt(after, to);
  assert.ok(Math.abs(before.x - now.x) < 1e-9 && Math.abs(before.y - now.y) < 1e-9);
});

test('a page larger than its holder never leaves bare ground beside it', () => {
  assert.deepEqual(withinReach({ scale: 3, x: 900, y: -900 }, page, holder), { scale: 3, x: 360, y: -410 });
  assert.deepEqual(withinReach({ scale: 3, x: -12, y: 34 }, page, holder), { scale: 3, x: -12, y: 34 });
});

test('a page smaller than its holder lies in the middle', () => {
  // (a little larger than the whole page: wider than the holder, but not yet as tall)
  assert.deepEqual(withinReach({ scale: 1.2, x: 100, y: 100 }, page, holder), { scale: 1.2, x: 36, y: 0 });
  assert.deepEqual(withinReach({ scale: 0.8, x: 50, y: 50 }, page, holder), { scale: 0.8, x: 0, y: 0 });
});

test('the slider goes as far from 1 to 2 as from 2 to 4, and ends at the whole page and the largest', () => {
  assert.ok(Math.abs((shareOf(4, 5) - shareOf(2, 5)) - shareOf(2, 5)) < 1e-9);
  assert.equal(shareOf(1, 5), 0);
  assert.equal(shareOf(5, 5), 1);
  // (pinched a little smaller than the whole page, it stays at its end)
  assert.equal(shareOf(0.8, 5), 0);
  for (const scale of [1, 1.7, 2.5, 5]) assert.ok(Math.abs(scaleAt(shareOf(scale, 5), 5) - scale) < 1e-9);
});

test('its number has one place after the point, or none', () => {
  assert.deepEqual([1, 1.04, 2.5, 3.333, 5].map(inWords), ['1', '1', '2.5', '3.3', '5']);
});

// How far apart two fingers were while they only moved the page, frame by frame (90 a second), read from Sean's recording of the Pixel 6
// (Dec 28, 2026): in thousandths more than they began with.
const WANDERING = [0, 6, 7, 17, 23, 33, 37, 44, 66, 66, 67, 62, 68, 61, 64, 64, 69, 59, 75, 64, 53, 61, 64, 56, 51, 40, 40, 45, 45, 40, 29, 35, 35, 33, 33, 36, 44, 54, 55, 50, 56, 34, 23, 26, 19, 21, 18];
const FRAME = 1000 / 90;

test('fingers that only move the page leave its size alone, though they never keep their distance', () => {
  for (const began of [120, 260]) {
    const larger = spreading(began, 0);
    WANDERING.forEach((more, k) => assert.equal(larger(began * Math.exp(more / 1000), (k + 1) * FRAME), 1));
  }
});

test('fingers that spread make the page larger, without a jump, and without the trembling', () => {
  // (from 120 to 480 pixels in 0.8 s, with the trembling of the recording on it)
  const larger = spreading(120, 0), sizes = [];
  for (let k = 1; k <= 72; k++) sizes.push(larger(120 * 4 ** (k / 72) * Math.exp((WANDERING[k % WANDERING.length] - WANDERING[(k + 1) % WANDERING.length]) / 1000), k * FRAME));
  const first = sizes.findIndex((size) => size !== 1);
  assert.ok(first > 3 && first < 12, `it begins at frame ${first}`);
  for (let k = 1; k < sizes.length; k++) assert.ok(sizes[k] >= sizes[k - 1] && sizes[k] / sizes[k - 1] < 1.04, `frame ${k}: ${sizes[k - 1]} to ${sizes[k]}`);
  assert.ok(sizes.at(-1) > 3.2 && sizes.at(-1) < 3.6, `at the end ${sizes.at(-1)} times`);
});

test('fingers close together must move some pixels before the size follows', () => {
  const larger = spreading(40, 0);
  assert.equal(larger(50, 10), 1);
  assert.ok(Math.abs(larger(53, 20) - 1) < 0.02, 'from 52 on it counts');
  assert.ok(larger(80, 60) > 1.1);
});
