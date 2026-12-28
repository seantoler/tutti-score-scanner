// pinch-zoom.test.mjs — looking closely at a page in the viewer (app/scanner/pinch-zoom.js): where the page goes under two
// fingers, and what the slider under it (zoom-slider.js) makes of a size. The touches themselves are tried in the apps (tools/phone-test.mjs, ios/App/AppTests/ScannerTest.swift).  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withinReach, movedTo } from '../../app/scanner/pinch-zoom.js';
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
