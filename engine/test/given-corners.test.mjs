// Tests for a page's corners as the person set them (engine/src/given-corners.js), on a made-up photo. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornersOfMap, cutToCorners, isPage, turnedCorners } from '../src/given-corners.js';
import { gridMap } from '../src/page-map.js';

const near = (got, wanted, most, words) => got.forEach((value, k) => assert.ok(Math.abs(value - wanted[k]) <= most, `${words}: ${got} for ${wanted}`));

test('corners turn with their photo, and four quarter turns bring them back', () => {
  const corners = [0.1, 0.2, 0.8, 0.25, 0.85, 0.9, 0.05, 0.95];
  // (a quarter to the right: what was near the left side is now near the top, and what was near the top near the right side)
  near(turnedCorners(corners, 1), [0.8, 0.1, 0.75, 0.8, 0.1, 0.85, 0.05, 0.05], 1e-9, 'a quarter turn');
  near(turnedCorners(corners, 4), corners, 1e-9, 'all the way round');
  near(turnedCorners(turnedCorners(corners, 1), -1), corners, 1e-9, 'there and back');
  assert.deepEqual(turnedCorners(corners, 0), corners);
});

test('four corners make a page unless its sides cross or one is pushed in', () => {
  assert.equal(isPage([0, 0, 1, 0, 1, 1, 0, 1]), true);
  assert.equal(isPage([0, 1, 1, 1, 1, 0, 0, 0]), true, 'whichever way round');
  assert.equal(isPage([1, 0, 0, 0, 1, 1, 0, 1]), false, 'two sides cross');
  assert.equal(isPage([0, 0, 1, 0, 0.3, 0.3, 0, 1]), false, 'one corner is pushed in');
});

// A photo where every pixel says where it is: red its column, green its row.
function placesPhoto(w, h) {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = 4 * (y * w + x); rgba[o] = x; rgba[o + 1] = y; rgba[o + 2] = 200; rgba[o + 3] = 255; }
  return rgba;
}

test('the photo is cut along the corners: the page stays as it was, and everything else is a dark table', () => {
  const w = 240, h = 200, corners = [60, 40, 180, 44, 186, 160, 56, 156].map((at, k) => at / (k % 2 ? h : w));
  const { data, w: W, h: H, x0, y0 } = cutToCorners(placesPhoto(w, h), w, h, corners);
  const at = (x, y) => [...data.subarray(4 * ((y - y0) * W + x - x0), 4 * ((y - y0) * W + x - x0) + 4)];
  for (const [x, y] of [[120, 100], [64, 48], [176, 50], [180, 154], [62, 150], [120, 42], [120, 157]]) assert.deepEqual(at(x, y), [x, y, 200, 255], `the page at ${x}, ${y}`);
  assert.deepEqual(at(120, 40), [120, 40, 200, 255], 'the head may be bowed upward in its middle');
  for (const [x, y] of [[50, 100], [194, 100], [120, 34], [120, 166], [180, 36], [54, 162]]) assert.deepEqual(at(x, y), [38, 38, 38, 255], `the table at ${x}, ${y}`);
  assert.ok(x0 < 56 && y0 < 40 && x0 + W > 186 && y0 + H > 160 && W < 160 && H < 145, `a little table is kept round the page: ${[x0, y0, W, H]}`);
});

test('a page that runs out of the photo is cut at the photo’s edge, with table beyond it', () => {
  const w = 100, h = 100, { data, w: W, x0, y0 } = cutToCorners(placesPhoto(w, h), w, h, [0, 0, 1, 0, 1, 1, 0, 1]);
  assert.ok(x0 < 0 && y0 < 0);
  assert.deepEqual([...data.subarray(4 * (-y0 * W - x0), 4 * (-y0 * W - x0) + 3)], [0, 0, 200], 'the photo’s first pixel');
  assert.deepEqual([...data.subarray(0, 4)], [38, 38, 38, 255]);
});

test('where the model put the page gives its corners in the photo', () => {
  // a page lying straight in a picture of 200 x 300 that begins at (40, 10) in a photo of 400 x 320
  const gx = new Float32Array(31 * 45), gy = new Float32Array(31 * 45);
  for (let r = 0; r < 45; r++) for (let c = 0; c < 31; c++) { gx[r * 31 + c] = -0.8 + 1.6 * c / 30; gy[r * 31 + c] = -0.9 + 1.7 * r / 44; }
  const map = gridMap(gx, gy, 31, 45, 200, 300, 900, 1200);
  near(cornersOfMap(map, { x0: 40, y0: 10 }, 400, 320), [0.15, 0.078, 0.55, 0.078, 0.55, 0.875, 0.15, 0.875], 0.012, 'the corners');
  near(cornersOfMap(map, { x0: 0 }, 200, 300), [0.1, 0.05, 0.9, 0.05, 0.9, 0.9, 0.1, 0.9], 0.012, 'in the whole photo');
});
