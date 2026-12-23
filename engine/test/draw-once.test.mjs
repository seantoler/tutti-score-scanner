// draw-once.test.mjs — the maps (src/page-map.js) and drawing the page once from the photo (src/render.js),
// and the engine's use of them (processImage's `source`). Made-up pictures only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridMap, gridMapAt, columnMap, columnMapAt } from '../src/page-map.js';
import { drawOnce } from '../src/render.js';
import { processImage, compose, DPI } from '../src/score-engine.js';
import { modelFlatten, MODEL_INPUT } from '../src/model-flatten.js';
import { fakePhoto } from './fake-music.mjs';

const [GRID_WIDTH, GRID_HEIGHT] = MODEL_INPUT.grid;

// The model's answer for a page that is already flat (every point stays where it is), bent sideways by `bend`:
// bend(row) is how far, as a share of the photo's half-width, the grid's row is pushed to the right.
function grid(bend = () => 0) {
  const values = new Float32Array(2 * GRID_WIDTH * GRID_HEIGHT);
  for (let row = 0; row < GRID_HEIGHT; row++) for (let column = 0; column < GRID_WIDTH; column++) {
    const index = row * GRID_WIDTH + column;
    values[index] = (2 * column + 1) / GRID_WIDTH - 1 + bend(row);
    values[GRID_WIDTH * GRID_HEIGHT + index] = (2 * row + 1) / GRID_HEIGHT - 1;
  }
  return values;
}
const planes = values => [values.subarray(0, GRID_WIDTH * GRID_HEIGHT), values.subarray(GRID_WIDTH * GRID_HEIGHT)];

test('a grid that moves nothing maps every point of the flat picture to the same point of the photo', () => {
  const [gx, gy] = planes(grid());
  const map = gridMap(gx, gy, GRID_WIDTH, GRID_HEIGHT, 1200, 1600, 1200, 1600), place = new Float32Array(2);
  for (const [x, y] of [[100, 100], [601.5, 799.25], [1100, 1500]]) {
    gridMapAt(map, x, y, place);
    assert.ok(Math.abs(place[0] - x) < 0.01 && Math.abs(place[1] - y) < 0.01, `(${x}, ${y}) went to (${place[0]}, ${place[1]})`);
  }
});

test('between the grid\'s points the map follows a smooth bend, not straight pieces', () => {
  // The page is pushed sideways in a wave, four waves down the page. Halfway between two grid rows, straight
  // pieces would be 0.7 px off the wave on a 1200 px photo; the smooth joining must be within a tenth of a pixel.
  const wave = row => 0.03 * Math.sin(2 * Math.PI * 4 * row / GRID_HEIGHT);
  const [gx, gy] = planes(grid(wave));
  const map = gridMap(gx, gy, GRID_WIDTH, GRID_HEIGHT, 1200, 1600, 1200, 1600), place = new Float32Array(2);
  let worst = 0;
  for (let between = 5.5; between < GRID_HEIGHT - 6; between += 1) {
    const y = (between + 0.5) * 1600 / GRID_HEIGHT - 0.5, x = 600;
    gridMapAt(map, x, y, place);
    const expected = x + wave(between) * 1200 / 2;
    worst = Math.max(worst, Math.abs(place[0] - expected));
  }
  assert.ok(worst < 0.1, `off the wave by ${worst.toFixed(3)} px between grid points`);
});

test('the page-to-flat map gives back what was stored, and reads evenly between stored columns', () => {
  const map = columnMap(50, 3), xs = new Float32Array(3), ys = new Float32Array(3), place = new Float32Array(2);
  for (let x = 0; x < 50; x++) if (map.wants(x)) { for (let row = 0; row < 3; row++) { xs[row] = 2 * x + row; ys[row] = 100 + row - x / 10; } map.take(x, xs, ys, 1, 0); }
  for (const [x, row] of [[0, 0], [8, 1], [13.5, 2], [49, 1], [47.25, 0]]) {
    columnMapAt(map, x, row, place);
    assert.ok(Math.abs(place[0] - (2 * x + row)) < 1e-3 && Math.abs(place[1] - (100 + row - x / 10)) < 1e-3, `(${x}, ${row}) read as (${place[0]}, ${place[1]})`);
  }
});

// A small photo with a pattern, and maps that move nothing, for drawOnce.
function patternAndMaps() {
  const w = 240, h = 160, gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gray[y * w + x] = 128 + 100 * Math.sin(x / 9) * Math.cos(y / 7);
  const [gx, gy] = planes(grid());
  const toPhoto = gridMap(gx, gy, GRID_WIDTH, GRID_HEIGHT, w, h, w, h);
  const toFlat = columnMap(w, h), xs = new Float32Array(h), ys = new Float32Array(h);
  for (let x = 0; x < w; x++) if (toFlat.wants(x)) { for (let row = 0; row < h; row++) { xs[row] = x; ys[row] = row; } toFlat.take(x, xs, ys, 1, 0); }
  const flat = { w, h, junk: new Uint8Array(w * h), clips: new Uint8Array(w * h), cutTop: 0, cutBot: h - 1 };
  return { w, h, gray, toPhoto, toFlat, flat };
}

test('drawn through maps that move nothing, the page is the photo', () => {
  const { w, h, gray, toPhoto, toFlat, flat } = patternAndMaps();
  const { out, bad } = drawOnce({ photo: { gray, w, h }, toPhoto, toFlat, flat });
  let worst = 0;
  // (the outer few pixels are left out: past the grid's outermost points the model's map runs on level, so the edge is not the photo's)
  for (let y = 12; y < h - 12; y++) for (let x = 12; x < w - 12; x++) { assert.equal(bad[y * w + x], 0); worst = Math.max(worst, Math.abs(out[y * w + x] - gray[y * w + x])); }
  assert.ok(worst <= 1, `a pixel differs from the photo by ${worst}`);
});

test('erased places are marked, not drawn', () => {
  const { w, h, gray, toPhoto, toFlat, flat } = patternAndMaps();
  for (let y = 40; y < 60; y++) for (let x = 100; x < 120; x++) { flat.junk[y * w + x] = 1; flat.clips[y * w + x] = 1; }
  const { out, bad, clipOut } = drawOnce({ photo: { gray, w, h }, toPhoto, toFlat, flat });
  let worst = 0;
  for (let y = 12; y < h - 12; y++) for (let x = 12; x < w - 12; x++) if (!bad[y * w + x]) worst = Math.max(worst, Math.abs(out[y * w + x] - gray[y * w + x]));
  assert.ok(worst <= 1, `a pixel that was drawn differs from the photo by ${worst}`);
  assert.equal(bad[50 * w + 110], 1); assert.equal(clipOut[50 * w + 110], 1);
  assert.equal(bad[50 * w + 90], 0); assert.equal(clipOut[50 * w + 90], 0);
});

test('with the photo handed on, the engine draws the page from it: same page, same size, set on the sheet as it is', async () => {
  const photo = fakePhoto({ width: 2400, height: 3200, staves: 8 });
  const flat = await modelFlatten(photo.rgba, photo.width, photo.height, () => grid(), { outH: 3200 });
  assert.ok(flat.map && flat.map.photoW === photo.width, 'modelFlatten hands back its map');
  const options = { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true };
  const [before] = processImage(flat.data, flat.w, flat.h, options);
  const [once] = processImage(flat.data, flat.w, flat.h, { ...options, source: { rgba: photo.rgba, w: photo.width, h: photo.height, map: flat.map } });
  assert.equal(once.error, undefined, `the engine gave up: ${once.error}`);
  assert.equal(once.once, true); assert.equal(before.once, false);
  assert.equal(once.staves, before.staves); assert.equal(once.W, before.W); assert.equal(once.H, before.H);
  // the same print in the same places: nearly every pixel of the sheet is ink in both or paper in both. (Above and
  // below the sheet, whose edges are the photo's rows 191 and 3007, a strip of the dark table was drawn; drawn from the
  // photo it is left out, as nothing past the paper is shown.)
  const top = Math.round(191 * once.H / photo.height), foot = Math.round(3007 * once.H / photo.height);
  let differ = 0, ink = 0, table = 0;
  for (let y = 0; y < once.H; y++) for (let x = 0; x < once.W; x++) {
    const a = once.buf[y * once.W + x] < 128, b = before.buf[y * once.W + x] < 128;
    if (y < top || y > foot) { if (a) table++; continue; }
    if (a || b) ink++;
    if (a !== b) differ++;
  }
  assert.equal(table, 0, 'the table shows above or below the sheet');
  assert.ok(ink > 1000 && differ < 0.2 * ink, `${differ} of ${ink} ink pixels differ between the two ways of drawing`);
  // set on the 9 x 12 inch sheet without being redrawn: the sheet's pixels are the page's own
  const sheet = compose(once, 9 * DPI, 12 * DPI, 0);
  const left = Math.round((9 * DPI - once.W) / 2), above = Math.round((12 * DPI - once.H) / 2);
  for (const [x, y] of [[300, 400], [1200, 1700], [2000, 3000]]) assert.equal(sheet[(y + above) * 9 * DPI + x + left], once.buf[y * once.W + x]);
});
