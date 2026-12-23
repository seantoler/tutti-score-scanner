// compiled-passes.test.mjs: the compiled routines (compiled/passes.c, src/compiled-passes.js) must give the same answer as the plain
// JavaScript beside them, byte for byte. Each piece of work is done both ways on made-up pictures.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SOURCE_FINGERPRINT } from '../src/compiled-code.js';
import { plainOnly, below, toned } from '../src/compiled-passes.js';
import { columnMap, gridMap } from '../src/page-map.js';
import { drawOnce, grayOf } from '../src/render.js';
import { modelFlatten, MODEL_INPUT } from '../src/model-flatten.js';
import { photoAsFlat } from '../src/sheet-model.js';
import { correctedMap } from '../src/solve-page.js';
import { leanIn } from '../src/letter-lean.js';
import { smoothPaper } from '../src/color-layer.js';
import { processImage } from '../src/score-engine.js';
import { fakePhoto } from './fake-music.mjs';

const [GRID_WIDTH, GRID_HEIGHT] = MODEL_INPUT.grid;
function chance(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

// The same work with the compiled routines and without. Answers [quick, plain].
function bothWays(work) {
  const quick = work(); plainOnly(true);
  try { return [quick, work()]; } finally { plainOnly(false); }
}

// A photo in color: soft shades, hard edges, noise, and stretches of pure white and pure black (where rounding matters most).
function photo(w, h, seed) {
  const next = chance(seed), rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, kind = ((x >> 5) + (y >> 5)) % 4;
    for (let c = 0; c < 3; c++) rgba[o + c] = kind === 0 ? 255 : kind === 1 ? 128 + 120 * Math.sin((x + c * 9) / 11) * Math.cos(y / 8) : kind === 2 ? next() * 256 : (x % 7 < 2 ? 0 : 240);
    rgba[o + 3] = 255;
  }
  return rgba;
}
// A model's grid: a page a little smaller than the photo, curled, turned a little, with its left side past the photo's edge.
function grid(out = 0) {
  const values = new Float32Array(2 * GRID_WIDTH * GRID_HEIGHT);
  for (let row = 0; row < GRID_HEIGHT; row++) for (let column = 0; column < GRID_WIDTH; column++) {
    const u = column / (GRID_WIDTH - 1), v = row / (GRID_HEIGHT - 1), i = row * GRID_WIDTH + column;
    values[i] = -0.93 - out + (1.86 + out) * u + 0.03 * Math.sin(3 * v); values[GRID_WIDTH * GRID_HEIGHT + i] = -0.9 + 1.8 * v + 0.05 * Math.sin(3 * u) * (1 - v);
  }
  return values;
}
const planes = values => [values.subarray(0, GRID_WIDTH * GRID_HEIGHT), values.subarray(GRID_WIDTH * GRID_HEIGHT)];
const same = (quick, plain, what) => { let first = -1; for (let i = 0; i < plain.length && first < 0; i++) if (quick[i] !== plain[i]) first = i; assert.equal(quick.length, plain.length, what); assert.equal(first, -1, `${what}: ${quick[first]} instead of ${plain[first]} at ${first}`); };

test('the compiled code in src was made from the source beside it (npm run build:compiled)', () => {
  assert.equal(createHash('sha256').update(readFileSync(new URL('../compiled/passes.c', import.meta.url))).digest('hex'), SOURCE_FINGERPRINT);
});

test('the flat copy, and the small picture the model is shown', async () => {
  for (const [w, h, seed, out] of [[487, 701, 1, 0], [640, 480, 2, 0.12], [333, 1000, 3, 0]]) {
    const rgba = photo(w, h, seed), shown = [], infer = async input => { shown.push(input); return grid(out); };
    const quick = await modelFlatten(rgba, w, h, infer, { outH: 900 }); plainOnly(true);
    let plain; try { plain = await modelFlatten(rgba, w, h, infer, { outH: 900 }); } finally { plainOnly(false); }
    same(quick.data, plain.data, `${w} x ${h}, the flat copy`); same(shown[0], shown[2], 'the model\'s picture'); same(shown[1], shown[3], 'and its mirror image');
  }
});

// A page's maps, the marks on the flat picture and the photo in gray, for the drawing routines.
function page(w, h, seed) {
  const next = chance(seed), [gx, gy] = planes(grid(0.05)), flatW = 420, flatH = 610, gray = grayOf(photo(w, h, seed), w, h);
  const toPhoto = gridMap(gx, gy, GRID_WIDTH, GRID_HEIGHT, w, h, flatW, flatH), toFlat = columnMap(401, 577);
  for (let row = 0; row < 577; row++) for (let k = 0; k < toFlat.cols; k++) { const x = toFlat.columns[k]; toFlat.fx[row * toFlat.cols + k] = -3 + 1.06 * x + 4 * Math.sin(row / 50); toFlat.fy[row * toFlat.cols + k] = -5 + 1.08 * row + 6 * Math.sin(x / 90); }
  const junk = new Uint8Array(flatW * flatH), clips = new Uint8Array(flatW * flatH);
  for (let k = 0; k < 9; k++) { const x0 = next() * 380 | 0, y0 = next() * 560 | 0; for (let y = y0; y < y0 + 40; y++) for (let x = x0; x < x0 + 30; x++) { junk[y * flatW + x] = 1; if (k % 2) clips[y * flatW + x] = 1; } }
  return { photo: { gray, w, h }, toPhoto, toFlat, flat: { w: flatW, h: flatH, junk, clips, cutTop: 7, cutBot: flatH - 4.5 } };
}

test('the finished page, drawn through the flat picture and straight from the photo', () => {
  for (const [w, h, seed] of [[500, 700, 4], [811, 640, 5]]) {
    const job = page(w, h, seed), [quick, plain] = bothWays(() => drawOnce(job));
    for (const key of ['out', 'bad', 'clipOut']) same(quick[key], plain[key], key);
    assert.ok(plain.bad.includes(1) && plain.clipOut.includes(1), 'the made-up page has places with nothing to show');
    const [onPhoto, onPhotoPlainly] = bothWays(() => photoAsFlat(job.toPhoto, job.flat));
    same(onPhoto.flat.junk, onPhotoPlainly.flat.junk, 'junk in the photo'); same(onPhoto.flat.clips, onPhotoPlainly.flat.clips, 'clips in the photo');
    const [straight, straightPlainly] = bothWays(() => drawOnce({ ...job, toPhoto: onPhoto.toPhoto, flat: onPhoto.flat }));
    for (const key of ['out', 'bad', 'clipOut']) same(straight[key], straightPlainly[key], `straight from the photo: ${key}`);
  }
});

test('the corrected map', () => {
  const { toFlat } = page(500, 700, 6);
  const correction = { sideways: (x, y) => 5 * Math.sin(x / 70 + y / 130) + 1e-3 * y, upDown: (x, y) => 7 * Math.cos(x / 95) * Math.sin(y / 60) };
  const [quick, plain] = bothWays(() => correctedMap(toFlat, correction));
  same(quick.fx, plain.fx, 'along'); same(quick.fy, plain.fy, 'down');
});

test('the lean of print, in boxes of every size and at the page\'s edges', () => {
  const w = 300, h = 200, next = chance(7), page = new Uint8Array(w * h).fill(255);
  for (let k = 0; k < 60; k++) { const x0 = next() * w, y0 = next() * h, lean = next() * 0.4 - 0.1; for (let y = 0; y < 22; y++) for (let t = 0; t < 3; t++) { const x = Math.round(x0 + lean * y + t), yy = Math.round(y0 - y); if (x >= 0 && x < w && yy >= 0) page[yy * w + x] = next() * 60; } }
  let read = 0;
  for (const [x0, x1, y0, y1] of [[0, 299, 0, 199], [-5, 60, -5, 40], [250, 320, 150, 220], [100, 104, 20, 24], [31, 88, 77, 120], [10, 40, 60, 190]]) {
    const [quick, plain] = bothWays(() => leanIn(page, w, h, x0, x1, y0, y1)); assert.deepEqual(quick, plain, `${x0}..${x1}, ${y0}..${y1}`); if (plain) read++;
  }
  assert.ok(read >= 3, 'some of the boxes have a lean to read');
});

test('grays, masks, tones and the paper\'s smooth surface', () => {
  const w = 173, h = 131, rgba = photo(w, h, 8), next = chance(9);
  const [gray, grayPlainly] = bothWays(() => grayOf(rgba, w, h)); same(gray, grayPlainly, 'gray');
  for (const limit of [1, 80, 170, 255]) { const [quick, plain] = bothWays(() => below(gray, limit)); same(quick, plain, `below ${limit}`); }
  const levels = Uint16Array.from({ length: w * h }, () => next() * 1021), bad = Uint8Array.from({ length: w * h }, () => (next() < 0.2 ? 1 : 0)), curve = Uint8Array.from({ length: 1025 }, (_, i) => i / 4.1);
  const [tones, tonesPlainly] = bothWays(() => toned(levels, bad, curve)); same(tones, tonesPlainly, 'tones');
  const cells = { w: 90, h: 120, rgb: new Uint8Array(90 * 120 * 3), off: new Uint8Array(90 * 120) };
  for (let i = 0; i < 90 * 120; i++) { for (let c = 0; c < 3; c++) cells.rgb[i * 3 + c] = 200 + 30 * Math.sin((i % 90) / 60) - 10 * c - (next() < 0.1 ? 120 : 6 * next()); cells.off[i] = next() < 0.05 ? 1 : 0; }
  const [paper, paperPlainly] = bothWays(() => smoothPaper(cells)); assert.deepEqual(paper.tone, paperPlainly.tone);
  for (let k = 0; k < 40; k++) { const x = next() * 90, y = next() * 120; assert.equal(paper.at(x, y), paperPlainly.at(x, y)); }
});

test('whole pages: a photo cleaned by the engine alone, and one through the model\'s flat copy', async () => {
  const made = fakePhoto(), [rgba, w, h] = [made.rgba || made.data, made.w || made.width, made.h || made.height];
  const options = { profile: 'phone', eraseColor: true, pageW: 9, pageH: 12, parts: [[0, 1]] };
  const [quick, plain] = bothWays(() => processImage(rgba, w, h, options)[0]); assert.ok(plain.buf, plain.error); same(quick.buf, plain.buf, 'the engine alone');
  const flatGrid = new Float32Array(2 * GRID_WIDTH * GRID_HEIGHT);
  for (let r = 0; r < GRID_HEIGHT; r++) for (let c = 0; c < GRID_WIDTH; c++) { flatGrid[r * GRID_WIDTH + c] = (2 * c + 1) / GRID_WIDTH - 1; flatGrid[GRID_WIDTH * GRID_HEIGHT + r * GRID_WIDTH + c] = (2 * r + 1) / GRID_HEIGHT - 1; }
  const flat = await modelFlatten(rgba, w, h, async () => flatGrid, { outH: h });
  const [through, throughPlainly] = bothWays(() => processImage(flat.data, flat.w, flat.h, { ...options, preflattened: true, keepColor: true, source: { rgba, w, h, map: flat.map } })[0]);
  assert.ok(throughPlainly.buf, throughPlainly.error); same(through.buf, throughPlainly.buf, 'through the flat copy');
});
