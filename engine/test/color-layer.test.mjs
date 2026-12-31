// color-layer.test.mjs — printed color kept (src/color-layer.js, the engine's keepColor option): tinted boxes and
// colored pictures are found on the finished page and drawn in color; shadows, blurred notes and whatever lies
// at the sheet's side are not. Made-up pages only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridMap, columnMap } from '../src/page-map.js';
import { printedColor, layColorOver, smoothPaper, quarterPage, packRegions, unpackRegions, downscaleColor, tintsAsPaper } from '../src/color-layer.js';
import { processImage, compose, composeColor } from '../src/score-engine.js';
import { modelFlatten, MODEL_INPUT } from '../src/model-flatten.js';
import { plainOnly } from '../src/compiled-passes.js';
import { fakePhoto, addColoredMark } from './fake-music.mjs';

const [GRID_WIDTH, GRID_HEIGHT] = MODEL_INPUT.grid;
// The model's answer for a page that is already flat: every point stays where it is.
function flatGrid() {
  const values = new Float32Array(2 * GRID_WIDTH * GRID_HEIGHT);
  for (let row = 0; row < GRID_HEIGHT; row++) for (let column = 0; column < GRID_WIDTH; column++) {
    values[row * GRID_WIDTH + column] = (2 * column + 1) / GRID_WIDTH - 1;
    values[GRID_WIDTH * GRID_HEIGHT + row * GRID_WIDTH + column] = (2 * row + 1) / GRID_HEIGHT - 1;
  }
  return values;
}

const WIDTH = 1200, HEIGHT = 1600;
/* A made-up finished page and its "photo" (the same picture: the maps move nothing).
 * Paper that is lit unevenly (brighter at the top left, a little warm), with thin black staff-like lines.
 * `paint(set)` draws on it: set(x, y, [red, green, blue] as shares of the paper there) or set(x, y, null, darkBy).
 */
function madeUpPage(paint = () => {}) {
  const shares = new Float32Array(WIDTH * HEIGHT * 3).fill(1);
  const set = (x, y, share) => { if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return; const i = (Math.round(y) * WIDTH + Math.round(x)) * 3; shares[i] = share[0]; shares[i + 1] = share[1]; shares[i + 2] = share[2]; };
  const darken = (x, y, by) => { const i = (y * WIDTH + x) * 3; shares[i] *= by; shares[i + 1] *= by; shares[i + 2] *= by; };
  // staff-like lines, 2 pixels thick, in groups of five
  for (let staff = 0; staff < 6; staff++) for (let line = 0; line < 5; line++) for (let x = 150; x < 1050; x++) for (let t = 0; t < 2; t++) set(x, 150 + staff * 240 + line * 14 + t, [0.12, 0.12, 0.12]);
  paint({ set, darken });
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4), gray = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const i = y * WIDTH + x, lit = 228 * (1 - 0.12 * x / WIDTH - 0.08 * y / HEIGHT);
    rgba[i * 4] = Math.min(255, lit * 1.02 * shares[i * 3]); rgba[i * 4 + 1] = Math.min(255, lit * shares[i * 3 + 1]); rgba[i * 4 + 2] = Math.min(255, lit * 0.96 * shares[i * 3 + 2]); rgba[i * 4 + 3] = 255;
    // the black-and-white page the engine would make of it: whatever is clearly darker than paper black (ink,
    // and a strong color with it), everything else white (a light tint too)
    gray[i] = (shares[i * 3] + shares[i * 3 + 1] + shares[i * 3 + 2]) / 3 < 0.75 ? 0 : 255;
  }
  const values = flatGrid(), count = GRID_WIDTH * GRID_HEIGHT;
  const toPhoto = gridMap(values.subarray(0, count), values.subarray(count), GRID_WIDTH, GRID_HEIGHT, WIDTH, HEIGHT, WIDTH, HEIGHT);
  const toFlat = columnMap(WIDTH, HEIGHT), xs = new Float32Array(HEIGHT), ys = new Float32Array(HEIGHT);
  for (let x = 0; x < WIDTH; x++) if (toFlat.wants(x)) { for (let row = 0; row < HEIGHT; row++) { xs[row] = x; ys[row] = row; } toFlat.take(x, xs, ys, 1, 0); }
  return { photo: { rgba, w: WIDTH, h: HEIGHT }, toPhoto, toFlat, bad: new Uint8Array(WIDTH * HEIGHT), gray };
}
const box = (set, x0, y0, x1, y1, share) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, share); };
const LAVENDER = [0.88, 0.84, 0.92], MAGENTA = [0.75, 0.25, 0.5];
const pixel = (page, x, y) => [page[(y * WIDTH + x) * 3], page[(y * WIDTH + x) * 3 + 1], page[(y * WIDTH + x) * 3 + 2]];

test('a plain page of music has no printed color', () => {
  assert.equal(printedColor(madeUpPage()), null);
});

test('the paper is read as one smooth surface, and its color with it', () => {
  const page = madeUpPage(({ set }) => box(set, 300, 500, 900, 900, LAVENDER));
  const cells = quarterPage(page.photo, page.toPhoto, page.toFlat, page.bad), paper = smoothPaper(cells);
  // brightness at three places against what was painted (the mean of the three channels): within 2%
  for (const [x, y] of [[100, 100], [600, 700], [1100, 1500]]) {
    const lit = 228 * (1 - 0.12 * x / WIDTH - 0.08 * y / HEIGHT) * (1.02 + 1 + 0.96) / 3;
    assert.ok(Math.abs(paper.at(x / 4, y / 4) / lit - 1) < 0.02, `at ${x}, ${y}: ${paper.at(x / 4, y / 4).toFixed(1)} for ${lit.toFixed(1)}`);
  }
  // the large tinted box did not pull the surface down (it would then pass for paper)
  assert.ok(paper.tone[0] > paper.tone[2] + 0.03, `the paper is a little warm: ${paper.tone.join(', ')}`);
});

test('a dark shape of a color of its own on a light tint keeps its color, and black words beside it stay black', () => {
  const TAN = [0.96, 0.86, 0.66], BLUE = [0.3, 0.5, 0.62];
  const page = madeUpPage(({ set }) => {
    box(set, 300, 520, 900, 860, TAN);
    // the shape, with the grain of printed paper in it
    for (let y = 600; y < 700; y++) for (let x = 360; x < 460; x++) { const grain = 1 + 0.08 * Math.sin(x * 2.1 + y * 1.3); set(x, y, BLUE.map(share => share * grain)); }
    for (let x = 560; x < 860; x += 9) box(set, x, 600, x + 3, 640, [0.1, 0.1, 0.1]);
  });
  const color = printedColor(page); assert.ok(color, 'something was found');
  const drawn = layColorOver(page.gray, WIDTH, HEIGHT, color.regions, { scale: 1, left: 0, top: 0 });
  let speckled = 0;
  for (let y = 610; y < 690; y++) for (let x = 370; x < 450; x++) { const [r, , b] = pixel(drawn, x, y); if (!(b > r + 30)) speckled++; }
  assert.equal(speckled, 0, `${speckled} pixels of the blue shape are not blue`);
  const [r, g, b] = pixel(drawn, 561, 620); assert.ok(Math.max(r, g, b) < 60, `the words came out ${r}, ${g}, ${b}`);
});

test('a light tinted box with print on it is found, and drawn as tint with the page\'s own crisp print', () => {
  const page = madeUpPage(({ set }) => {
    box(set, 300, 520, 900, 860, LAVENDER);
    for (let x = 340; x < 860; x += 9) box(set, x, 600, x + 3, 640, [0.1, 0.1, 0.1]);   // "words" in it: thin dark strokes
  });
  const color = printedColor(page);
  assert.ok(color, 'something was found');
  const print = color.found.filter(group => group.print);
  assert.equal(print.length, 1, JSON.stringify(color.found));
  assert.ok(print[0].cells > 4000 && print[0].step >= 0.08 && !print[0].touchesEdge, JSON.stringify(print[0]));
  assert.equal(color.regions.length, 1); assert.equal(color.regions[0].lightTint, true);
  const inColor = layColorOver(page.gray, WIDTH, HEIGHT, color.regions);
  const [r, g, b] = pixel(inColor, 600, 760);
  assert.ok(b > g + 8 && r > g && g > 180 && g < 245, `inside the box the page is lavender: ${r}, ${g}, ${b}`);
  const stroke = pixel(inColor, 341, 620);
  assert.ok(stroke[0] < 40 && stroke[1] < 40 && stroke[2] < 40, `a stroke in the box is black, from the page: ${stroke}`);
  const between = pixel(inColor, 346, 620);
  assert.ok(between[1] > 170, `between two strokes the tint shows, not a smear of the strokes: ${between}`);
  // away from the box nothing changes: a staff line is still black, paper still white
  assert.deepEqual(pixel(inColor, 600, 150), [0, 0, 0]); assert.deepEqual(pixel(inColor, 600, 300), [255, 255, 255]); assert.deepEqual(pixel(inColor, 100, 700), [255, 255, 255]);
});

test('a tint so pale that only parts of it count as colored is found whole', () => {
  // The light blue box of the Primer book's p. 21: its color goes a little above and below what counts as clearly colored, so
  // only the inner part of it did here, and at that part's outline hardly anything changes.
  const pale = (x, y) => { const inside = Math.min(x - 250, 849 - x, y - 460, 859 - y), strength = inside > 40 ? 0.115 : 0.085; return [1 - strength, 1 - strength / 3, 1]; };
  const page = madeUpPage(({ set }) => { for (let y = 460; y < 860; y++) for (let x = 250; x < 850; x++) set(x, y, pale(x, y)); });
  const color = printedColor(page);
  assert.ok(color, 'the box was left out');
  const kept = color.regions.find(region => region.w > 580 && region.h > 380);
  assert.ok(kept, `the box was kept in part only: ${color.regions.map(region => `${region.w} x ${region.h}`)}`);
  assert.ok(kept.x >= 230 && kept.y >= 440 && kept.x + kept.w <= 870 && kept.y + kept.h <= 880, 'more than the box was kept');
  // paler still, as in dim light (Primer p. 14): what counts is that its color starts all at once at its outline
  const dim = printedColor(madeUpPage(({ set }) => { for (let y = 460; y < 860; y++) for (let x = 250; x < 850; x++) { const s = Math.min(x - 250, 849 - x, y - 460, 859 - y) > 40 ? 0.108 : 0.072; set(x, y, [1 - s, 1 - s / 3, 1]); } }));
  assert.ok(dim && dim.regions.some(region => region.w > 580 && region.h > 380), 'the box in dim light was left out');
  // the same color fading out into the paper on every side has no outline: a glow or a reflection, not print
  const glow = madeUpPage(({ set }) => { for (let y = 200; y < 1400; y++) for (let x = 200; x < 1000; x++) { const s = 0.13 * Math.max(0, 1 - Math.hypot((x - 600) / 390, (y - 800) / 590)); set(x, y, [1 - s, 1 - s / 3, 1]); } });
  assert.equal(printedColor(glow), null);
});

test('a small strongly colored picture is found, and drawn from the photo', () => {
  const page = madeUpPage(({ set }) => { for (let y = 0; y < 130; y++) for (let x = -y / 2; x < y / 2; x++) set(700 + x, 1000 + y, MAGENTA); });
  const color = printedColor(page);
  assert.ok(color && color.found.some(group => group.print && group.color > 0.3), JSON.stringify(color && color.found));
  assert.equal(color.regions[0].lightTint, false);
  const [r, g, b] = pixel(layColorOver(page.gray, WIDTH, HEIGHT, color.regions), 700, 1090);
  assert.ok(r > b + 30 && b > g + 30, `the picture is magenta: ${r}, ${g}, ${b}`);
});

test('a shadow is not print: it fades out at its rim', () => {
  // a broad soft shadow, darkest in its middle (a fifth darker), a little bluish
  const page = madeUpPage(({ darken }) => { for (let y = 500; y < 1100; y++) for (let x = 250; x < 950; x++) { const d = Math.hypot((x - 600) / 350, (y - 800) / 300); if (d < 1) darken(x, y, 1 - 0.2 * (1 - d * d)); } });
  assert.equal(printedColor(page), null);
});

test('blurred noteheads are not print: gray, small, however sharp their outline', () => {
  const page = madeUpPage(({ set }) => { for (let n = 0; n < 12; n++) for (let y = -24; y <= 24; y++) for (let x = -30; x <= 30; x++) if ((x / 30) ** 2 + (y / 24) ** 2 <= 1) set(200 + n * 70 + x, 420 + (n % 3) * 240 + y, [0.6, 0.6, 0.6]); });
  assert.equal(printedColor(page), null);
});

test('what lies at the sheet\'s side or beside something erased is not print', () => {
  // a skin-colored strip at the left edge (a finger's rim), and a colored patch against an erased area
  const page = madeUpPage(({ set }) => { box(set, 20, 600, 110, 900, [0.9, 0.7, 0.6]); box(set, 700, 1200, 860, 1330, MAGENTA); });
  for (let y = 1180; y < 1350; y++) for (let x = 860; x < 1000; x++) page.bad[y * WIDTH + x] = 1;   // erased right beside the patch
  const color = printedColor(page);
  assert.equal(color, null, JSON.stringify(color && color.found));
  // the same patch with nothing erased beside it is print
  page.bad.fill(0);
  assert.ok(printedColor(page).found.some(group => group.print));
});

test('laying color over the page: nothing where a region lays nothing, all of it where it lays all, and no harm past the page\'s edge', () => {
  const gray = new Uint8Array(40 * 30).fill(255);
  const region = { x: 30, y: 20, w: 20, h: 20, rgb: new Uint8Array(20 * 20 * 3).fill(100), alpha: new Uint8Array(20 * 20) };
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) region.alpha[y * 20 + x] = x < 5 ? 255 : 0;
  const page = layColorOver(gray, 40, 30, [region]);
  assert.equal(page.length, 40 * 30 * 3);
  assert.equal(page[(22 * 40 + 31) * 3], 100); assert.equal(page[(22 * 40 + 37) * 3], 255); assert.equal(page[(5 * 40 + 5) * 3], 255);
});

test('for a black-and-white print a tint counts as paper: the picture stays dark and its colored ground turns white', () => {
  // a 6 x 2 place on an 8 x 4 page: a pink ground (brightness about 170), with two dark pixels of a picture
  const w = 6, h = 2, rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h).fill(255);
  for (let i = 0; i < w * h; i++) { rgb[i * 3] = 215; rgb[i * 3 + 1] = 150; rgb[i * 3 + 2] = 190; }
  for (const i of [2, 9]) { rgb[i * 3] = 40; rgb[i * 3 + 1] = 35; rgb[i * 3 + 2] = 45; }
  alpha[5] = 0; // (a corner of the box that is not part of the place)
  const gray = new Uint8Array(8 * 4).fill(255); for (let i = 8; i < 24; i++) gray[i] = 20; // the gray page had the whole place dark
  const out = tintsAsPaper(gray, 8, 4, [{ x: 1, y: 1, w, h, rgb, alpha }]);
  const at = (x, y) => out[y * 8 + x];
  assert.ok(at(1, 1) >= 150 && at(2, 1) >= 150 && at(5, 2) >= 150, 'the pink ground is on the white side of the cut (150)');
  assert.ok(at(3, 1) < 150 && at(4, 2) < 150, 'the picture is on the black side');
  assert.equal(at(6, 1), 20, 'a pixel outside the place is left as it was');
  assert.equal(at(0, 0), 255); assert.equal(at(0, 1), 20);
  assert.deepEqual([...gray.slice(8, 12)], [20, 20, 20, 20], 'the page handed in is not changed');
});

test('for a black-and-white print: a light gray box (hardly any color) is paper too, and its text stays', () => {
  const w = 5, h = 1, rgb = new Uint8Array(w * h * 3).fill(225), alpha = new Uint8Array(w * h).fill(255);
  rgb[6] = rgb[7] = rgb[8] = 30;
  const out = tintsAsPaper(new Uint8Array(5).fill(200), 5, 1, [{ x: 0, y: 0, w, h, rgb, alpha }]);
  assert.ok(out[0] >= 150 && out[1] >= 150 && out[4] >= 150); assert.ok(out[2] < 150);
});

test('color regions packed into one run of bytes come back as they were', () => {
  const regions = [
    { x: 10, y: 20, w: 3, h: 2, lightTint: true, rgb: Uint8Array.from({ length: 18 }, (_, i) => i), alpha: Uint8Array.from({ length: 6 }, (_, i) => 200 + i) },
    { x: 7, y: 1, w: 1, h: 4, rgb: Uint8Array.from({ length: 12 }, (_, i) => 100 + i), alpha: Uint8Array.from({ length: 4 }, (_, i) => 50 + i) },
  ];
  const packed = packRegions(regions);
  assert.equal(packed.bytes.length, 3 * 2 * 4 + 1 * 4 * 4);
  assert.deepEqual(packed.list, [{ x: 10, y: 20, w: 3, h: 2, lightTint: true, ink: false }, { x: 7, y: 1, w: 1, h: 4, lightTint: false, ink: false }]);
  // (through a copy of the bytes, as when they have been kept in a file)
  const back = unpackRegions(JSON.parse(JSON.stringify(packed.list)), new Uint8Array(packed.bytes.buffer.slice(0)));
  back.forEach((region, i) => { assert.deepEqual([...region.rgb], [...regions[i].rgb]); assert.deepEqual([...region.alpha], [...regions[i].alpha]); assert.equal(region.x, regions[i].x); assert.equal(region.h, regions[i].h); });
});

test('a color page made smaller: each new pixel is the mean of the pixels it stands for', () => {
  const rgb = new Uint8Array(4 * 2 * 3);
  for (let i = 0; i < 8; i++) { rgb[i * 3] = i < 4 ? 100 : 200; rgb[i * 3 + 1] = i % 4 < 2 ? 0 : 40; rgb[i * 3 + 2] = 255; }
  const small = downscaleColor(rgb, 4, 2, 2);
  assert.equal(small.w, 2); assert.equal(small.h, 1);
  assert.deepEqual([...small.data], [150, 0, 255, 255, 150, 40, 255, 255]);
});

test('the sheet in color: the regions land where the page itself was put', () => {
  // a page set on the sheet as it is (the usual case): 270 x 356 on a 270 x 360 sheet, two rows down
  const region = { x: 100, y: 200, w: 8, h: 8, rgb: Uint8Array.from({ length: 8 * 8 * 3 }, (_, i) => [200, 50, 120][i % 3]), alpha: new Uint8Array(64).fill(255) };
  const page = { pre: true, once: true, W: 270, H: 356, X0: 0, Wr: 270, buf: new Uint8Array(270 * 356).fill(255), color: { regions: [region] } };
  page.buf[204 * 270 + 104] = 0;
  const sheet = compose(page, 270, 360, 0), inColor = composeColor(page, sheet, 270, 360);
  assert.equal(sheet[206 * 270 + 104], 0, 'the page sits two rows down on the sheet');
  assert.deepEqual([...inColor.subarray((206 * 270 + 104) * 3, (206 * 270 + 104) * 3 + 3)], [200, 50, 120]);
  assert.deepEqual([...inColor.subarray((201 * 270 + 104) * 3, (201 * 270 + 104) * 3 + 3)], [255, 255, 255], 'above the region the sheet is as it was');
  // a page fitted to the sheet (twice the size here): the region is fitted with it
  const small = { pre: true, once: false, W: 135, H: 180, X0: 0, Wr: 135, buf: new Uint8Array(135 * 180).fill(255), color: { regions: [{ ...region, x: 50, y: 100 }] } };
  const fitted = composeColor(small, compose(small, 270, 360, 0), 270, 360);
  assert.deepEqual([...fitted.subarray((208 * 270 + 108) * 3, (208 * 270 + 108) * 3 + 3)], [200, 50, 120]);
  assert.deepEqual([...fitted.subarray((190 * 270 + 108) * 3, (190 * 270 + 108) * 3 + 3)], [255, 255, 255]);
  // no color, no color sheet
  assert.equal(composeColor({ ...page, color: undefined }, sheet, 270, 360), null);
});

test('the engine with keepColor: a colored picture inside the page is kept, a colored thing at the sheet\'s side is still erased, and a page without printed color comes out the same', async () => {
  const run = async (photo, keepColor) => {
    const flat = await modelFlatten(photo.rgba, photo.width, photo.height, () => flatGrid(), { outH: 3200 });
    const [page] = processImage(flat.data, flat.w, flat.h, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true, keepColor, source: { rgba: photo.rgba, w: photo.width, h: photo.height, map: flat.map } });
    assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
    return page;
  };
  // a finger-colored thing lying across the sheet's right edge, between two staves
  const atTheSide = fakePhoto({ width: 2400, height: 3200, staves: 8 });
  addColoredMark(atTheSide, { left: 2010, top: 1130, width: 190, height: 150, red: 205, green: 150, blue: 120 });
  const plain = await run(atTheSide, false), kept = await run(atTheSide, true);
  assert.equal(kept.color, undefined, 'nothing printed in color on this page');
  assert.deepEqual(kept.buf, plain.buf, 'the page is the same, pixel for pixel, with and without keepColor');
  // the same page with a magenta picture in the middle, between two other staves
  const withPicture = fakePhoto({ width: 2400, height: 3200, staves: 8 });
  addColoredMark(withPicture, { left: 2010, top: 1130, width: 190, height: 150, red: 205, green: 150, blue: 120 });
  addColoredMark(withPicture, { left: 1000, top: 1420, width: 400, height: 130, red: 190, green: 60, blue: 130 });
  const erased = await run(withPicture, false), page = await run(withPicture, true);
  assert.equal(erased.color, undefined);
  assert.ok(page.color && page.color.regions.length === 1, `one region: ${JSON.stringify(page.color && page.color.found)}`);
  const inColor = layColorOver(page.buf, page.W, page.H, page.color.regions);
  let magenta = 0, magentaAtTheSide = 0;
  for (let y = 0; y < page.H; y++) for (let x = 0; x < page.W; x++) { const i = (y * page.W + x) * 3; if (inColor[i] > inColor[i + 1] + 60 && inColor[i + 2] > inColor[i + 1] + 30) { magenta++; if (x > 0.8 * page.W) magentaAtTheSide++; } }
  const expected = 400 * 130 * (page.W / 2400) ** 2;
  assert.ok(magenta > 0.7 * expected && magenta < 1.4 * expected, `the picture is there in color: ${magenta} pixels for about ${Math.round(expected)}`);
  assert.equal(magentaAtTheSide, 0);
  // the thing at the side is gone from both: the page is paper there
  const sideX = Math.round(2060 / 2400 * page.W), sideRows = [0.36, 0.37, 0.38].map(share => Math.round(share * page.H));
  for (const y of sideRows) for (const one of [page, erased]) assert.ok(one.buf[y * one.W + sideX] > 200, `paper at the side (${one.buf[y * one.W + sideX]})`);
  // without keepColor the picture is erased, as it always was: paper where it stood
  const middle = erased.buf[Math.round(1485 / 3200 * erased.H) * erased.W + Math.round(1200 / 2400 * erased.W)];
  assert.ok(middle > 200, `without keepColor the colored picture is erased (${middle})`);
});

test('a skin-colored picture in the middle of the page is print, kept in color: fingers are told by where they reach, never by their color', async () => {
  const photo = fakePhoto({ width: 2400, height: 3200, staves: 8 });
  // the color of the fingers in Sean's photos, as a picture between two staves, well clear of the sides
  addColoredMark(photo, { left: 1000, top: 1420, width: 400, height: 130, red: 205, green: 150, blue: 120 });
  const flat = await modelFlatten(photo.rgba, photo.width, photo.height, () => flatGrid(), { outH: 3200 });
  const [page] = processImage(flat.data, flat.w, flat.h, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true, keepColor: true, source: { rgba: photo.rgba, w: photo.width, h: photo.height, map: flat.map } });
  assert.equal(page.error, undefined);
  assert.ok(page.color && page.color.regions.length === 1, `the picture is kept: ${JSON.stringify(page.color && page.color.found)}`);
});

test('a picture printed near the fold is kept, not joined to the shading down the fold and dropped with it', () => {
  // the paper darkens toward the fold at the right, by a quarter over its last 300 px, top to bottom (p. 48)
  const page = madeUpPage(({ set, darken }) => {
    for (let y = 0; y < 220; y++) for (let x = -y / 2; x < y / 2; x++) set(1040 + x, 120 + y, MAGENTA);
    for (let y = 0; y < HEIGHT; y++) for (let x = 900; x < WIDTH; x++) darken(x, y, 1 - 0.25 * ((x - 900) / 300) ** 1.5);
  });
  const color = printedColor({ ...page, paperSides: ['right'] });
  assert.ok(color && color.found.some(group => group.print && 4 * group.box[0] > 900 && 4 * group.box[1] < 200), `the picture by the fold: ${JSON.stringify(color && color.found)}`);
});

/* Colored print without area to it (colored-strokes.js). */
// a made-up letter: an "n" of strokes `thick` pixels wide, 40 tall
const letter = (set, x, y, share, thick = 6) => { box(set, x, y, x + thick, y + 40, share); box(set, x + 24, y, x + 24 + thick, y + 40, share); box(set, x, y, x + 24, y + thick, share); };
const BLUE = [0.35, 0.4, 0.72], BLACK = [0.14, 0.12, 0.11];

test('a thin letter printed in color keeps its color, and the black letters beside it stay black', () => {
  const page = madeUpPage(({ set }) => {
    for (let k = 0; k < 12; k++) letter(set, 200 + k * 60, 1520 - 40, k === 5 ? BLUE : BLACK);
    box(set, 200 + 5 * 60 + 40, 1500, 200 + 5 * 60 + 43, 1505, BLUE);   // a speck of the same ink beside it
  });
  const found = printedColor(page);
  assert.equal(found.regions.length, 2); assert.equal(found.regions.every(region => region.ink), true);
  const colored = layColorOver(page.gray, WIDTH, HEIGHT, found.regions), [r, g, b] = pixel(colored, 200 + 5 * 60 + 2, 1500);
  assert.equal(b - r > 60 && b - g > 50, true, `the letter should be blue: ${[r, g, b]}`);
  assert.deepEqual(pixel(colored, 200 + 4 * 60 + 2, 1500), [0, 0, 0]);
  // its shape is the page's own: nothing is colored where the page is white
  for (let i = 0; i < WIDTH * HEIGHT; i++) if (page.gray[i] === 255 && colored[i * 3] !== 255) assert.fail('color outside the print');
  // for a black-and-white print it is black, as on the gray page
  assert.equal(Buffer.compare(tintsAsPaper(page.gray, WIDTH, HEIGHT, found.regions), page.gray), 0);
  // and what it is stays with it when the regions are kept in a file
  const packed = packRegions(found.regions); assert.equal(unpackRegions(packed.list, packed.bytes).every(region => region.ink), true);
});
test('black letters whose photo leans a little to one color are black: the page\'s own print says what black is', () => {
  assert.equal(printedColor(madeUpPage(({ set }) => { for (let k = 0; k < 14; k++) letter(set, 200 + k * 60, 1480, [0.30, 0.26, 0.22]); })) === null, true);
});
test('a black word on a tint stays black, and a colored letter only half on it is colored whole', () => {
  const page = madeUpPage(({ set }) => {
    for (let k = 0; k < 12; k++) letter(set, 200 + k * 60, 1480, BLACK);
    box(set, 400, 420, 800, 620, [0.95, 0.85, 0.55]);
    letter(set, 500, 500, BLACK); letter(set, 780, 500, BLUE);
  });
  const found = printedColor(page), colored = layColorOver(page.gray, WIDTH, HEIGHT, found.regions);
  assert.equal(Math.max(...pixel(colored, 503, 520)) < 60, true, 'the black letter on the tint');
  const [r, , b] = pixel(colored, 780 + 26, 520); assert.equal(b - r > 50, true, 'the half of the letter past the tint');
});
test('a big pattern of pale purple lines is colored, and does not pass for the page\'s black', () => {
  const PURPLE = [0.62, 0.5, 0.72], page = madeUpPage(({ set }) => {
    for (let k = 0; k < 14; k++) letter(set, 200 + k * 60, 1480, BLACK);
    for (let row = 0; row < 12; row++) for (let k = 0; k < 14; k++) box(set, 200 + k * 60, 300 + row * 5, 250 + k * 60, 302 + row * 5, PURPLE);
  });
  const colored = layColorOver(page.gray, WIDTH, HEIGHT, printedColor(page).regions);
  assert.deepEqual(pixel(colored, 203, 1500), [0, 0, 0], 'a black letter');
  const [r, g, b] = pixel(colored, 220, 301); assert.equal(b - g > 40 && r - g > 20, true, `a purple line: ${[r, g, b]}`);
});
// pale purple stripes with white paper between them, on the page and in the engine's black-and-white page (in gray tatters)
const PALE_PURPLE = [0.86, 0.8, 0.9];
const stripes = (set, x0, y0, x1, y1) => { for (let y = y0; y < y1; y += 18) box(set, x0, y, x1, y + 12, PALE_PURPLE); };
test('a tint printed in stripes is print even where it runs into the page\'s side, and the words on it stay black', () => {
  const page = madeUpPage(({ set }) => { stripes(set, 0, 300, 560, 600); letter(set, 300, 440, BLACK); letter(set, 800, 440, BLACK); });
  for (let y = 300; y < 600; y += 18) for (let x = 0; x < 560; x += 3) page.gray[(y + 6) * WIDTH + x] = 120;   // the tatters
  const found = printedColor(page); assert.ok(found, 'something was found'); assert.equal(found.found[0].striped, true);
  const colored = layColorOver(page.gray, WIDTH, HEIGHT, found.regions);
  for (const x of [15, 120, 540]) {
    const [r, g, b] = pixel(colored, x, 300 + 18 * 2 + 6); assert.equal(b - g > 15 && g > 150, true, `a stripe at ${x}: ${[r, g, b]}`);
    assert.equal(Math.min(...pixel(colored, x, 300 + 18 * 2 + 15)) > 235, true, `the paper between two stripes at ${x}: ${pixel(colored, x, 300 + 18 * 2 + 15)}`);
  }
  assert.equal(Math.max(...pixel(colored, 303, 460)) < 40, true, 'a letter on the stripes');
  assert.deepEqual(pixel(colored, 803, 460), [0, 0, 0], 'a letter beside them');
  // for a black-and-white print the stripes count as paper, and the letter stays
  const plain = tintsAsPaper(page.gray, WIDTH, HEIGHT, found.regions);
  assert.equal(plain[(300 + 18 * 2 + 6) * WIDTH + 120] > 150, true); assert.equal(plain[460 * WIDTH + 303] < 100, true);
});
test('a smooth colored thing at the page\'s side is still left out', () => {
  const page = madeUpPage(({ set }) => box(set, 0, 300, 560, 600, PALE_PURPLE));
  assert.equal(printedColor(page), null);
});
test('stripes that stay in the sheet\'s outermost margin are the edges of the book\'s other leaves, not print', () => {
  const page = madeUpPage(({ set }) => { for (let x = 1100; x < 1200; x += 18) box(set, x, 200, x + 12, 1500, PALE_PURPLE); });
  assert.equal(printedColor(page), null);
});

test('the compiled routines draw printed color exactly as the plain JavaScript does: tints, pictures, stripes, words', () => {
  let seed = 7; const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const grainy = (share, by) => share.map(part => part * (1 + by * (next() - 0.5)));
  const pages = {
    'a tan box with words and a blue shape': ({ set }) => {
      for (let y = 520; y < 860; y++) for (let x = 300; x < 900; x++) set(x, y, grainy([0.96, 0.86, 0.66], 0.03));
      for (let y = 600; y < 700; y++) for (let x = 360; x < 460; x++) set(x, y, grainy([0.3, 0.5, 0.62], 0.1));
      for (let x = 560; x < 860; x += 9) box(set, x, 600, x + 3, 640, [0.1, 0.1, 0.1]);
    },
    'a picture with black outlines': ({ set }) => {
      for (let y = 900; y < 1300; y++) for (let x = 200; x < 700; x++) set(x, y, grainy([0.5 + 0.4 * Math.sin(x / 40), 0.4, 0.5 + 0.3 * Math.cos(y / 30)], 0.2));
      for (let x = 200; x < 700; x += 60) box(set, x, 900, x + 6, 1300, [0.05, 0.05, 0.05]);
    },
    'a box in stripes with a word on it': ({ set }) => {
      for (let y = 700; y < 1100; y++) for (let x = 300; x < 900; x++) if (((x + y) >> 3) % 2) set(x, y, [0.75, 0.6, 0.9]);
      box(set, 500, 860, 700, 900, [0.08, 0.08, 0.08]);
    },
  };
  for (const [name, paint] of Object.entries(pages)) {
    const page = madeUpPage(paint);
    // (the page lies in the photo a little smaller, aside and curved, so that every pixel is weighed from sixteen)
    for (let k = 0; k < page.toFlat.cols; k++) for (let row = 0; row < HEIGHT; row++) { const i = row * page.toFlat.cols + k; page.toFlat.fx[i] = page.toFlat.fx[i] * 0.99 + 4.3 + 2 * Math.sin(row / 170); page.toFlat.fy[i] = page.toFlat.fy[i] * 0.995 + 3.1; }
    for (let y = 640; y < 660; y++) page.bad.fill(1, y * WIDTH + 320, y * WIDTH + 340);
    const work = () => { const found = printedColor(page); return { found, over: found && layColorOver(page.gray, WIDTH, HEIGHT, found.regions) }; };
    const quick = work(); plainOnly(true); let plain; try { plain = work(); } finally { plainOnly(false); }
    assert.ok(plain.found && plain.found.regions.length > 0, `${name}: drawn in color`);
    assert.deepEqual(quick.found, plain.found, name);
    assert.ok(Buffer.from(quick.over.buffer).equals(Buffer.from(plain.over.buffer)), `${name}, laid over the page`);
  }
});
