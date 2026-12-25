// sideways-book.test.mjs — books whose pages are wider than they are tall (src/sheet-size.js, open-book.js, written-tints.js,
// and what the engine does with them): the page is set on a sheet of its own shape, cut from the page facing it at the fold,
// and a colored ground with words on it stays. Made-up pages only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sheetFor, sheetOfPage } from '../src/sheet-size.js';
import { findFold, foldAt } from '../src/open-book.js';
import { writtenRuns, groundInPhoto } from '../src/written-tints.js';
import { modelFlatten, MODEL_INPUT } from '../src/model-flatten.js';
import { detectLayout, buildPdf, deflate } from '../src/score-engine.js';

const [GRID_WIDTH, GRID_HEIGHT] = MODEL_INPUT.grid;
const WHITE = [236, 234, 228], BLACK = [30, 30, 32];

// A picture of one color, and a way to paint boxes on it.
function picture(w, h, color = WHITE) {
  const rgba = new Uint8Array(w * h * 4);
  const set = (x, y, c) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const o = (y * w + x) * 4; rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255; };
  const box = (x0, y0, x1, y1, c) => { for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) set(x, y, c); };
  box(0, 0, w, h, color);
  return { rgba, w, h, set, box };
}
// A fold: a thin shadow all the way down, leaning and bending a little. Returns where it is at each row.
function drawFold(page, at, lean, bend = 0) {
  const place = y => at + lean * (y - page.h / 2) + bend * Math.sin(3 * y / page.h);
  for (let y = 0; y < page.h; y++) for (let d = -3; d <= 3; d++) { const x = Math.round(place(y)) + d, o = (y * page.w + x) * 4, dark = 1 - 0.09 * (1 - Math.abs(d) / 4); for (let c = 0; c < 3; c++) page.rgba[o + c] *= dark; }
  return place;
}

test('a page wider than tall gets a sheet on its side, any other the upright one', () => {
  assert.deepEqual(sheetFor(1300, 1000), { pageW: 12, pageH: 9 });
  assert.deepEqual(sheetFor(750, 1000), { pageW: 9, pageH: 12 });
  assert.deepEqual(sheetFor(1000, 1000), { pageW: 9, pageH: 12 });
  assert.deepEqual(sheetOfPage({ pre: true, W: 3500, H: 2650 }), { pageW: 12, pageH: 9 });
  assert.deepEqual(sheetOfPage({ pre: false, W: 3500, H: 2650 }), { pageW: 9, pageH: 12 });   // (without the model a page is not the whole sheet)
});

test('each page of a PDF has its own size', async () => {
  const image = async sheet => ({ data: await deflate(new Uint8Array(100)), w: 10, h: 10, bpc: 8, ...sheet });
  const text = new TextDecoder('latin1').decode(await buildPdf([await image({}), await image({ pageW: 12, pageH: 9 })], 9, 12));
  assert.deepEqual([...text.matchAll(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(found => [Number(found[1]), Number(found[2])]), [[648, 864], [864, 648]]);
});

test('the fold between two pages is found, leaning and bending', () => {
  const page = picture(1400, 750), place = drawFold(page, 900, -0.03, 8);
  for (let staff = 0; staff < 3; staff++) for (let line = 0; line < 5; line++) { page.box(100, 150 + staff * 200 + line * 10, 820, 152 + staff * 200 + line * 10, BLACK); page.box(980, 150 + staff * 200 + line * 10, 1330, 152 + staff * 200 + line * 10, BLACK); }
  for (const x of [100, 340, 580, 820]) page.box(x, 150, x + 2, 592, BLACK);   // barlines
  const fold = findFold(page.rgba, page.w, page.h);
  assert.ok(fold, 'no fold found');
  for (const height of [0.1, 0.5, 0.9]) assert.ok(Math.abs(foldAt(fold, height) * page.w - place(height * page.h)) < 6, `at ${height}: ${foldAt(fold, height) * page.w} for ${place(height * page.h)}`);
});

test('a colored ground’s edge, a long barline and a plain page are no fold', () => {
  const page = picture(1300, 750); page.box(700, 0, 1300, 750, [226, 196, 140]); page.box(300, 60, 303, 690, BLACK);
  assert.equal(findFold(page.rgba, page.w, page.h), null);
});

test('a sheet too wide for one page is two, even where the fold hardly shows', () => {
  const page = picture(1900, 750);
  assert.equal(foldAt(findFold(page.rgba, page.w, page.h), 0.5), 0.5);   // (nothing shows: the middle)
  drawFold(page, 1000, 0.01);
  assert.ok(Math.abs(foldAt(findFold(page.rgba, page.w, page.h), 0.5) * 1900 - 1000) < 6);
});

test('letters make a tint a ground; a finger has none', () => {
  const w = 900, h = 700, step = 3, gray = new Uint8Array(w * h).fill(235), cw = 300, ch = Math.ceil(h / step), grid = new Uint8Array(cw * ch);
  const tint = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { gray[y * w + x] = 190; if (x % step === 0 && y % step === 0) grid[y / step * cw + x / step] = 1; } };
  tint(0, 0, 420, 700); tint(600, 200, 900, 330);
  for (let row = 0; row < 3; row++) for (let letter = 0; letter < 8; letter++) for (let y = 0; y < 30; y++) for (let x = 0; x < 16; x++) gray[(100 + row * 150 + y) * w + 60 + letter * 40 + x] = 40;
  const found = writtenRuns(gray, w, h, { grid, cw, ch, step });
  assert.equal(found.written[found.lab[(300 / step) * cw + 30 / step]], 1);
  assert.equal(found.written[found.lab[(261 / step) * cw + 750 / step]], 0);
  // and the same in a photo whose map moves nothing
  const toPhoto = { step: 8, cols: 114, rows: 89, px: new Float32Array(114 * 89), py: new Float32Array(114 * 89), photoW: w, photoH: h };
  for (let r = 0; r < 89; r++) for (let c = 0; c < 114; c++) { toPhoto.px[r * 114 + c] = c * 8; toPhoto.py[r * 114 + c] = r * 8; }
  const onGround = groundInPhoto(found, { cw, ch, step }, toPhoto);
  assert.equal(onGround(200, 400), true); assert.equal(onGround(500, 400), false); assert.equal(onGround(750, 260), false);
});

// A model that answers that the sheet is the part x0..x1, y0..y1 of whatever picture it is shown (shares of it), or, asked again
// about a smaller picture, all of it.
function modelSeeing(x0, x1, y0, y1) {
  let asked = 0;
  return async () => {
    const [a, b, c, d] = asked++ === 0 ? [x0, x1, y0, y1] : [0.02, 0.98, 0.02, 0.98], count = GRID_WIDTH * GRID_HEIGHT, values = new Float32Array(2 * count);
    for (let row = 0; row < GRID_HEIGHT; row++) for (let column = 0; column < GRID_WIDTH; column++) {
      values[row * GRID_WIDTH + column] = 2 * (a + (b - a) * (column + 0.5) / GRID_WIDTH) - 1;
      values[count + row * GRID_WIDTH + column] = 2 * (c + (d - c) * (row + 0.5) / GRID_HEIGHT) - 1;
    }
    return values;
  };
}

test('of a sideways book, the page beside the fold is kept, and a strip of the facing page is not', async () => {
  // a photo of 1600 x 1200: the paper from 100 to 1600 across and 300 to 850 down, the fold at 850 (the page 750 x 550)
  const photo = picture(1600, 1200, [40, 40, 42]); photo.box(100, 300, 1600, 850, WHITE); drawFold(photo, 850, 0);
  photo.box(300, 500, 700, 510, BLACK); photo.box(1000, 500, 1500, 510, BLACK);
  const flat = await modelFlatten(photo.rgba, 1600, 1200, modelSeeing(100 / 1600, 0.8, 300 / 1200, 850 / 1200), { outH: 1600, mirrorToo: false });
  assert.ok(flat.w / flat.h > 1.25 && flat.w / flat.h < 1.5, `${flat.w} x ${flat.h}`);
  assert.equal(flat.h, 1200);   // (three quarters of outH: the sheet lies on its side)
});

test('both pages whole in the photo: the second is told of, and given when asked for', async () => {
  const photo = picture(2400, 1200, [40, 40, 42]); photo.box(200, 300, 2200, 1000, WHITE); drawFold(photo, 1230, 0);
  photo.box(400, 500, 900, 512, BLACK); photo.box(1500, 700, 2000, 712, BLACK);
  const seeing = () => modelSeeing(200 / 2400, 2200 / 2400, 300 / 1200, 1000 / 1200), first = await modelFlatten(photo.rgba, 2400, 1200, seeing(), { outH: 1600, mirrorToo: false });
  assert.equal(first.facing, 'right');   // (the left page is the larger by a little)
  const second = await modelFlatten(photo.rgba, 2400, 1200, seeing(), { outH: 1600, mirrorToo: false, keep: 'right' });
  assert.equal(second.facing, undefined);
  assert.ok(second.map.px[0] > 1150, `the second page starts at ${second.map.px[0]}`);
});

test('a page without staves is taken as the camera held it, and whole', () => {
  const page = picture(1600, 1200); page.box(300, 300, 700, 600, [240, 190, 40]);
  for (let key = 0; key < 9; key++) page.box(400 + 20 * key, 350, 402 + 20 * key, 550, BLACK);   // the keys of a piano: lines up and down
  const found = detectLayout(page.rgba, page.w, page.h);
  assert.equal(found.rot, 0); assert.deepEqual(found.parts, [[0, 1]]);
});
