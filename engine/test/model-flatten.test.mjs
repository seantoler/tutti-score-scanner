// Tests for the optional model step (src/model-flatten.js) and the engine's "preflattened" path.
// No real model is loaded here: a stand-in answers with the grid a perfect, already-flat page would get.
// Pages are made-up music from fake-music.mjs, never real scans.  Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processImage, compose, DPI } from '../src/score-engine.js';
import { modelFlatten, cropPage, MODEL_INPUT } from '../src/model-flatten.js';
import { fakePhoto } from './fake-music.mjs';

const [GRID_WIDTH, GRID_HEIGHT] = MODEL_INPUT.grid;

// The grid for a page that is already flat and fills the photo: every point stays where it is.
// Grid points sit at the centres of equal cells, so they run from just inside -1 to just inside 1.
function flatPageGrid() {
  const grid = new Float32Array(2 * GRID_WIDTH * GRID_HEIGHT);
  for (let row = 0; row < GRID_HEIGHT; row++) {
    for (let column = 0; column < GRID_WIDTH; column++) {
      const index = row * GRID_WIDTH + column;
      grid[index] = (2 * column + 1) / GRID_WIDTH - 1;
      grid[GRID_WIDTH * GRID_HEIGHT + index] = (2 * row + 1) / GRID_HEIGHT - 1;
    }
  }
  return grid;
}

test('the model is shown the page and its mirror image, at the size it expects', async () => {
  const photo = fakePhoto({ width: 1200, height: 1600, staves: 6 });
  const inputSizes = [];
  await modelFlatten(photo.rgba, photo.width, photo.height, input => { inputSizes.push(input.length); return flatPageGrid(); }, { outH: 800 });
  assert.deepEqual(inputSizes, [3 * MODEL_INPUT.width * MODEL_INPUT.height, 3 * MODEL_INPUT.width * MODEL_INPUT.height]);
});

test('a page the model calls flat comes back the same shape and nearly the same picture', async () => {
  const photo = fakePhoto({ width: 1200, height: 1600, staves: 6 });
  const flat = await modelFlatten(photo.rgba, photo.width, photo.height, () => flatPageGrid(), { outH: 1600 });
  assert.equal(flat.h, 1600);
  assert.ok(Math.abs(flat.w - 1200) <= 4, `width ${flat.w} should be about 1200`);
  let difference = 0, compared = 0;
  for (let y = 100; y < 1500; y += 7) for (let x = 100; x < Math.min(flat.w, 1200) - 100; x += 7) {
    difference += Math.abs(flat.data[(y * flat.w + x) * 4] - photo.rgba[(y * photo.width + x) * 4]); compared++;
  }
  assert.ok(difference / compared < 12, `average difference ${(difference / compared).toFixed(1)} out of 255 is too much`);
});

test('cutting a page out of a photo keeps a little extra on each side', () => {
  const photo = fakePhoto({ width: 1000, height: 400, staves: 2 });
  const crop = cropPage(photo.rgba, photo.width, photo.height, [0.2, 0.6], 0.03);
  assert.equal(crop.w, 460);
  assert.equal(crop.h, 400);
});

test('a preflattened page keeps every staff and fits the whole sheet on the page', () => {
  const photo = fakePhoto({ staves: 8, tilt: 0.003 });
  const [page] = processImage(photo.rgba, photo.width, photo.height, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true });
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  assert.equal(page.staves, 8);
  assert.equal(page.pre, true);
  // a preflattened page is fitted to the page by its own sheet; the staff width passed in is not used
  const pageWidth = 9 * DPI, pageHeight = 12 * DPI;
  assert.ok(page.W <= pageWidth + 2 && page.H <= pageHeight + 2, 'the sheet should already fit the page');
  const grey = compose(page, pageWidth, pageHeight, 1234);
  assert.deepEqual(grey, compose(page, pageWidth, pageHeight, 2000), 'the size must not depend on the staff width');
  const darkInRow = row => { let dark = 0; for (let x = 0; x < pageWidth; x++) if (grey[row * pageWidth + x] < 128) dark++; return dark; };
  for (const row of [0, 10, 40, pageHeight - 41, pageHeight - 11, pageHeight - 1]) assert.equal(darkInRow(row), 0, `row ${row} should be blank margin`);
});

// Paints a filled box of one color straight onto a fake photo.
function paintBox(photo, left, top, right, bottom, [red, green, blue]) {
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
    const index = (y * photo.width + x) * 4;
    photo.rgba[index] = red; photo.rgba[index + 1] = green; photo.rgba[index + 2] = blue;
  }
}

// How much dark there is in the page's left margin (left of the staves) after cleaning.
function darkInLeftMargin(photo) {
  const [page] = processImage(photo.rgba, photo.width, photo.height, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true });
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  let dark = 0;
  // the fake page's staves start 16% of the way across the photo; everything left of 15% is margin
  const marginWidth = Math.round(0.15 * page.W);
  for (let y = 0; y < page.H; y++) for (let x = 0; x < marginWidth; x++) if (page.buf[y * page.W + x] < 128) dark++;
  return dark;
}

test('the dark rim left beside an erased thumb goes too, but a dot printed near it stays', () => {
  const SKIN = [200, 150, 120], INK = [25, 25, 25];
  // a thumb reaching in from the table over the left margin; the engine erases it and a little around it
  const withThumb = () => { const photo = fakePhoto({ staves: 8 }); paintBox(photo, 300, 2000, 400, 2300, SKIN); return photo; };
  const clean = darkInLeftMargin(fakePhoto({ staves: 8 }));

  const rim = withThumb();
  paintBox(rim, 420, 2100, 450, 2160, INK);           // its shadow's rim, touching the erased patch
  assert.ok(darkInLeftMargin(rim) <= clean + 10, 'the rim beside the thumb should be gone');

  const dot = withThumb();
  paintBox(dot, 455, 2345, 469, 2359, INK);           // a printed dot close by, not touching the patch
  assert.ok(darkInLeftMargin(dot) >= clean + 60, 'a dot printed near the thumb should stay');
});

test('a preflattened page with no staves at all is kept, not refused', () => {
  // words and pictures only, like the first weeks of a beginner's piano book
  const photo = fakePhoto({ staves: 0 });
  paintBox(photo, 900, 1500, 1500, 1560, [25, 25, 25]);
  paintBox(photo, 900, 1700, 1300, 1760, [25, 25, 25]);
  const [page] = processImage(photo.rgba, photo.width, photo.height, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true });
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  assert.equal(page.staves, 0);
  assert.equal(page.how, 'model');
  let dark = 0; for (let i = 0; i < page.buf.length; i++) if (page.buf[i] < 128) dark++;
  assert.ok(dark > 20000, 'the two printed bars should still be on the page');
});

test('without the model step, a page with no staves is still refused', () => {
  const photo = fakePhoto({ staves: 0 });
  const [page] = processImage(photo.rgba, photo.width, photo.height, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12 });
  assert.ok(page.error, 'the old path cannot flatten a page without staves');
});

// A fake page that fills the whole picture, as the model step leaves it: the table around it is cut away.
function sheetOnly(photo) {
  const left = Math.round(photo.width * 0.1) + 4, top = Math.round(photo.height * 0.06) + 4;
  const width = photo.width - 2 * left, height = photo.height - 2 * top, rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) rgba.set(photo.rgba.subarray(((y + top) * photo.width + left) * 4, ((y + top) * photo.width + left + width) * 4), y * width * 4);
  return { rgba, width, height };
}

test('gray scraps and dark bits at the very edge of the sheet go, but black print near the edge stays', () => {
  const INK = [25, 25, 25], SMUDGE = [160, 160, 160];
  const darkIn = (sheet, x0, x1) => {
    const [page] = processImage(sheet.rgba, sheet.width, sheet.height, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true });
    assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
    const scale = page.W / sheet.width; let dark = 0;
    for (let y = 0; y < page.H; y++) for (let x = Math.round(x0 * scale); x < Math.round(x1 * scale); x++) if (page.buf[y * page.W + x] < 200) dark++;
    return dark;
  };
  const sheet = sheetOnly(fakePhoto({ staves: 8 }));
  paintBox(sheet, 30, 1500, 60, 1540, SMUDGE);                    // a fingertip's leftover shadow, gray
  paintBox(sheet, sheet.width - 40, 2000, sheet.width, 2020, INK); // the table showing past the paper, at the very side
  paintBox(sheet, 50, 900, 62, 930, INK);                         // a black printed mark near the edge (a page number's digit)
  assert.equal(darkIn(sheet, 20, 70) > 100, true, 'the black printed mark should stay');
  const smudgeOnly = sheetOnly(fakePhoto({ staves: 8 })); paintBox(smudgeOnly, 30, 1500, 60, 1540, SMUDGE);
  assert.equal(darkIn(smudgeOnly, 20, 70), 0, 'the gray scrap should be gone');
  assert.equal(darkIn(sheet, sheet.width - 45, sheet.width), 0, 'the dark bit at the side should be gone');
});

test('small icons in the foot of the page stay: one in a pale color beside a word, and one near the side that is no punched hole', () => {
  const INK = [25, 25, 25], PALE = [165, 165, 165];
  const sheet = sheetOnly(fakePhoto({ staves: 8 })), foot = sheet.height - 60;
  paintBox(sheet, 700, foot - 36, 706, foot, PALE); paintBox(sheet, 724, foot - 36, 730, foot, PALE); paintBox(sheet, 700, foot - 36, 730, foot - 30, PALE);   // the pale icon
  for (const x of [742, 762, 782]) paintBox(sheet, x, foot - 34, x + 8, foot, INK);   // the word it stands beside
  const side = Math.round(sheet.width * 0.03); paintBox(sheet, side, foot - 56, side + 26, foot, INK);   // a solid icon twice as tall as wide
  const lone = sheetOnly(fakePhoto({ staves: 8 })); paintBox(lone, 700, foot - 36, 730, foot, PALE);   // a smudge that stands alone
  const darkIn = (picture, x0, x1) => {
    const [page] = processImage(picture.rgba, picture.width, picture.height, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true });
    assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
    const scale = page.W / picture.width; let dark = 0;
    for (let y = Math.round((foot - 60) * scale); y < page.H; y++) for (let x = Math.round(x0 * scale); x < Math.round(x1 * scale); x++) if (page.buf[y * page.W + x] < 200) dark++;
    return dark;
  };
  assert.deepEqual([darkIn(sheet, 698, 732) > 100, darkIn(sheet, side - 2, side + 28) > 400, darkIn(lone, 698, 732) > 100], [true, true, false]);
});
