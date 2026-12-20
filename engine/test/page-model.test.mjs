// page-model.test.mjs — the page model, step 1: the camera and a flat sheet (docs/ENGINE-PLAN.md, Milestone 4;
// src/page-model.js), and the engine's use of it when it draws the page from the photo. Made-up pages only,
// never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sightOf, meetingDirection, cameraView, pageModel, linesForCamera, respacedMap, cameraRespacing, USUAL_LENS } from '../src/page-model.js';
import { columnMap, columnMapAt } from '../src/page-map.js';
import { processImage } from '../src/score-engine.js';
import { modelFlatten, MODEL_INPUT } from '../src/model-flatten.js';
import { sheet } from './plain-sheet.mjs';

const PHOTO_W = 2400, PHOTO_H = 3200, SHEET_W = 2400, SHEET_H = 3200;
const radians = angle => angle * Math.PI / 180;

/* A made-up camera over a flat sheet. The sheet (SHEET_W x SHEET_H, its own pixels) lies with its middle straight
 * ahead of the lens; the camera is tipped `nod` degrees (the sheet's top farther away) and swung `swing` degrees
 * (its right side farther away). lens: as on 35 mm film. Returns { see(X, Y) -> [x, y] in the photo,
 * back(x, y) -> [X, Y] on the sheet }. */
function cameraOver({ nod = 0, swing = 0, lens = USUAL_LENS, away = 1.08 }) {
  const length = Math.hypot(PHOTO_W, PHOTO_H) * lens / 43.27, a = radians(nod), b = radians(swing);
  // the sheet's left-to-right, top-to-bottom and facing directions as the camera sees them
  const across = [Math.cos(b), 0, Math.sin(b)], down = [Math.sin(a) * Math.sin(b), Math.cos(a), -Math.sin(a) * Math.cos(b)], facing = [-Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
  const far = away * length * USUAL_LENS / lens, middleX = (PHOTO_W - 1) / 2, middleY = (PHOTO_H - 1) / 2;
  return {
    see(X, Y) {
      const sx = X - (SHEET_W - 1) / 2, sy = Y - (SHEET_H - 1) / 2;
      const px = across[0] * sx + down[0] * sy, py = across[1] * sx + down[1] * sy, pz = across[2] * sx + down[2] * sy + far;
      return [length * px / pz + middleX, length * py / pz + middleY];
    },
    back(x, y) {
      const ray = [(x - middleX) / length, (y - middleY) / length, 1];
      const reach = facing[2] * far / (facing[0] * ray[0] + facing[1] * ray[1] + facing[2] * ray[2]);
      const px = reach * ray[0], py = reach * ray[1], pz = reach * ray[2] - far;
      return [across[0] * px + across[1] * py + across[2] * pz + (SHEET_W - 1) / 2, down[0] * px + down[1] * py + down[2] * pz + (SHEET_H - 1) / 2];
    },
  };
}

// The made-up sheet's lines: 40 staff lines (four systems of two staves) and five barlines in each system.
const STAFF_ROWS = [0, 1, 2, 3].flatMap(system => [0, 260].flatMap(staff => [0, 1, 2, 3, 4].map(line => 400 + system * 700 + staff + line * 22)));
const BAR_COLUMNS = [200, 700, 1200, 1700, 2200];
function sheetLines() {
  const level = STAFF_ROWS.map(row => { const points = []; for (let X = 200; X <= 2200; X += 40) points.push([X, row]); return points; });
  const upright = [0, 1, 2, 3].flatMap(system => BAR_COLUMNS.map(column => { const points = []; for (let Y = 400 + system * 700; Y <= 400 + system * 700 + 348; Y += 12) points.push([column, Y]); return points; }));
  return { level, upright };
}
// The lines as the model takes them: each point on the page (through `toPage`, sheet -> page) and in the photo.
function asLines(lines, camera, toPage, cut = 0) {
  return lines.map(points => ({ on: Float64Array.from(points.flatMap(([X, Y]) => toPage(X, Y))), seen: Float64Array.from(points.flatMap(([X, Y]) => { const [x, y] = camera.see(X, Y); return [x - cut, y]; })) }));
}
const WHOLE = { x: 0, y: 0, w: PHOTO_W, h: PHOTO_H };
// a page as the joint correction leaves one photographed at a tilt: every line level or upright, but the print
// closer together toward the right and toward the top, and the whole page 3 in 100 too tall
const squeezed = (X, Y) => [X + 80 * (X / SHEET_W) * (1 - X / SHEET_W), 1.03 * (Y - 60 * (Y / SHEET_H) * (1 - Y / SHEET_H))];

test('lines that are parallel on the paper give back how the camera was held', () => {
  for (const [nod, swing] of [[0, 0], [5, 0], [0, -4], [8, 3], [-12, 6]]) {
    const camera = cameraOver({ nod, swing }), length = Math.hypot(PHOTO_W, PHOTO_H) * USUAL_LENS / 43.27, { level, upright } = sheetLines();
    const sights = lines => lines.map(points => sightOf(Float64Array.from(points.flatMap(([X, Y]) => { const [x, y] = camera.see(X, Y); return [(x - (PHOTO_W - 1) / 2) / length, (y - (PHOTO_H - 1) / 2) / length]; }))));
    const view = cameraView(meetingDirection(sights(level)), meetingDirection(sights(upright)));
    const tilt = Math.acos(Math.cos(radians(nod)) * Math.cos(radians(swing))) * 180 / Math.PI;
    assert.ok(Math.abs(view.tilt - tilt) < 0.01, `tipped ${nod} and swung ${swing}: the camera is ${tilt.toFixed(2)} degrees off, found ${view.tilt.toFixed(2)}`);
    assert.ok(view.offSquare < 0.01, `the two directions came out ${view.offSquare.toFixed(3)} degrees off square`);
  }
});

test('a page whose print sits closer together at one end is re-spaced to the camera\'s flat sheet, its height against its width from the camera', () => {
  const camera = cameraOver({ nod: 6, swing: -3 }), { level, upright } = sheetLines(), said = [];
  const model = pageModel({ pageW: SHEET_W, pageH: Math.round(1.03 * SHEET_H), level: asLines(level, camera, squeezed), upright: asLines(upright, camera, squeezed), lens: USUAL_LENS, frame: WHOLE }, text => said.push(text));
  assert.ok(model, `the model was left out: ${said.join('; ')}`);
  assert.ok(Math.abs(model.stats.tilt - Math.acos(Math.cos(radians(6)) * Math.cos(radians(3))) * 180 / Math.PI) < 0.05, `tilt ${model.stats.tilt}`);
  // the barlines come out evenly spaced (they are 500 apart on the sheet), and so do the systems (700 apart)
  const columns = BAR_COLUMNS.map(X => model.along(squeezed(X, 0)[0])), rows = [0, 1, 2, 3].map(system => model.down(squeezed(0, 400 + system * 700)[1]));
  const before = BAR_COLUMNS.map(X => squeezed(X, 0)[0]), unevenBefore = Math.max(...before.slice(1).map((x, k) => x - before[k])) - Math.min(...before.slice(1).map((x, k) => x - before[k]));
  const gaps = values => values.slice(1).map((value, k) => value - values[k]), uneven = values => Math.max(...gaps(values)) - Math.min(...gaps(values));
  assert.ok(unevenBefore > 15, 'the made-up page was meant to be uneven');
  assert.ok(uneven(columns) < 1, `barlines still ${uneven(columns).toFixed(2)} px uneven (${unevenBefore.toFixed(1)} before)`);
  assert.ok(uneven(rows) < 1, `systems still ${uneven(rows).toFixed(2)} px uneven`);
  // one size for both directions: 700 down is to 500 along as on the sheet (the page came in 3 in 100 too tall)
  const shape = gaps(rows)[0] / gaps(columns)[0];
  assert.ok(Math.abs(shape / (700 / 500) - 1) < 0.002, `height against width is ${shape.toFixed(4)}, on the sheet 1.4`);
  // the page's height follows: its old edges are the new page's edges, so nothing is cut off and nothing added;
  // it stays as wide as it was (it is drawn once, at the width it is kept at)
  assert.equal(model.pageW, SHEET_W);
  assert.ok(Math.abs(model.along(0)) < 1e-9 && Math.abs(model.down(0)) < 1e-9, 'the old top left corner is the new one');
  assert.ok(Math.abs(model.along(SHEET_W - 1) - (model.pageW - 1)) <= 0.5 && Math.abs(model.down(Math.round(1.03 * SHEET_H) - 1) - (model.pageH - 1)) <= 0.5, 'the old bottom right corner is the new one');
  assert.ok(Math.abs(model.pageH / model.pageW / (SHEET_H / SHEET_W) - 1) < 0.004, `the page came in 3 in 100 too tall; it goes out ${model.pageW} x ${model.pageH}, the sheet's shape`);
  // and what it says back agrees with what it says: back.along is along backwards
  for (const x of [-30, 0, 333, 1900, SHEET_W + 20]) assert.ok(Math.abs(model.back.along(model.along(x)) - x) < 1e-3);
  for (const y of [-30, 0, 333, 2900, 3400]) assert.ok(Math.abs(model.back.down(model.down(y)) - y) < 1e-3);
});

test('a page that is spaced as the sheet is stays as it is', () => {
  const camera = cameraOver({ nod: 7, swing: 4 }), { level, upright } = sheetLines(), same = (X, Y) => [X, Y];
  const model = pageModel({ pageW: SHEET_W, pageH: SHEET_H, level: asLines(level, camera, same), upright: asLines(upright, camera, same), lens: USUAL_LENS, frame: WHOLE });
  assert.ok(model.stats.largestAlong < 0.05 && model.stats.largestDown < 0.05, `moved by ${model.stats.largestAlong} and ${model.stats.largestDown} px`);
});

test('the lens\'s length is used: the caller\'s when given, 26 mm when not, and the whole photo\'s middle when the page was cut out of it', () => {
  const { level, upright } = sheetLines(), same = (X, Y) => [X, Y];
  // a photo taken through a longer lens, read with that lens's length: the tilt is found
  const long = cameraOver({ nod: 8, lens: 52 });
  const told = pageModel({ pageW: SHEET_W, pageH: SHEET_H, level: asLines(level, long, same), upright: asLines(upright, long, same), lens: 52, frame: WHOLE });
  assert.equal(told.stats.lens, 52);
  assert.ok(Math.abs(told.stats.tilt - 8) < 0.02, `tilt ${told.stats.tilt}`);
  // not told, it takes 26 and gets the tilt of that photo wrong (by half)
  const untold = pageModel({ pageW: SHEET_W, pageH: SHEET_H, level: asLines(level, long, same), upright: asLines(upright, long, same), frame: WHOLE });
  assert.equal(untold.stats.lens, USUAL_LENS);
  assert.ok(Math.abs(untold.stats.tilt - 4) < 0.3, `tilt ${untold.stats.tilt}`);
  // a page cut out of a wider photo, 300 pixels in from its left: with the frame told, the same answer
  const usual = cameraOver({ nod: 5, swing: 6 });
  const whole = pageModel({ pageW: SHEET_W, pageH: SHEET_H, level: asLines(level, usual, squeezed), upright: asLines(upright, usual, squeezed), frame: WHOLE });
  const cut = pageModel({ pageW: SHEET_W, pageH: SHEET_H, level: asLines(level, usual, squeezed, 300), upright: asLines(upright, usual, squeezed, 300), frame: { x: -300, y: 0, w: PHOTO_W, h: PHOTO_H } });
  assert.ok(Math.abs(whole.stats.tilt - cut.stats.tilt) < 1e-6 && Math.abs(whole.along(1000) - cut.along(1000)) < 1e-6);
  // with the cut taken for the whole photo, the lens is thought to have looked somewhere else: another camera
  const mistaken = pageModel({ pageW: SHEET_W, pageH: SHEET_H, level: asLines(level, usual, squeezed, 300), upright: asLines(upright, usual, squeezed, 300), frame: WHOLE });
  assert.ok(Math.abs(mistaken.stats.tilt - whole.stats.tilt) > 0.01, `tilt ${mistaken.stats.tilt} against ${whole.stats.tilt}`);
});

test('it is left out where it cannot be trusted, and says why', () => {
  const camera = cameraOver({ nod: 5 }), { level, upright } = sheetLines(), same = (X, Y) => [X, Y];
  const tried = (levelLines, uprightLines, photo = camera) => { const said = []; const model = pageModel({ pageW: SHEET_W, pageH: SHEET_H, level: asLines(levelLines, photo, same), upright: asLines(uprightLines, photo, same), frame: WHOLE }, text => said.push(text)); return { model, said: said.join(' ') }; };
  assert.ok(tried(level, upright).model, 'the whole sheet is enough');
  let result = tried(level.slice(0, 5), upright);
  assert.equal(result.model, null); assert.match(result.said, /too few lines/);
  result = tried(level, upright.slice(0, 3));
  assert.equal(result.model, null); assert.match(result.said, /too few lines/);
  // every upright line in one narrow strip of the page: near-enough one line, which says nothing about where lines meet
  result = tried(level, [0, 1, 2, 3].flatMap(system => [1200, 1260].map(column => upright[system * 5].map(([, Y]) => [column, Y]))));
  assert.equal(result.model, null); assert.match(result.said, /too close together/);
  // level lines from one staff's height only
  result = tried(level.slice(0, 10), upright);
  assert.equal(result.model, null); assert.match(result.said, /too close together/);
  // a photo in which the paper's level and upright directions are not square (a sheared picture, as no camera over
  // a flat sheet gives): not believed
  const sheared = { see(X, Y) { const [x, y] = camera.see(X, Y); return [x + 0.12 * (y - PHOTO_H / 2), y]; } };
  result = tried(level, upright, sheared);
  assert.equal(result.model, null); assert.match(result.said, /off square/);
});

// Maps that move nothing: page -> flat picture, and flat picture -> photo.
function stillMaps(pageW, pageH) {
  const toFlat = columnMap(pageW, pageH), xs = new Float32Array(pageH), ys = new Float32Array(pageH);
  for (const column of toFlat.columns) { for (let row = 0; row < pageH; row++) { xs[row] = column; ys[row] = row; } toFlat.take(column, xs, ys, 1, 0); }
  const step = 8, cols = Math.ceil((pageW - 1) / step) + 1, rows = Math.ceil((pageH - 1) / step) + 1, px = new Float32Array(cols * rows), py = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { px[r * cols + c] = c * step; py[r * cols + c] = r * step; }
  return { toFlat, toPhoto: { step, cols, rows, px, py, flatW: pageW, flatH: pageH, photoW: pageW, photoH: pageH } };
}

test('lines of words are taken for the camera only where the staff lines alone are too few', () => {
  const pageW = 1600, pageH = 2400, { toFlat, toPhoto } = stillMaps(pageW, pageH);
  const staffReadings = tops => tops.flatMap((top, staff) => [0, 1, 2, 3, 4].flatMap(line => { const out = []; for (let x = 200; x <= 1400; x += 8) out.push({ x, y: top + 16 * line, row: top + 16 * line, staff, line }); return out; }));
  const upright = x => { const rows = [], xs = []; for (let row = 300; row <= 700; row++) { rows.push(row); xs.push(x); } return { rows: Float32Array.from(rows), xs: Float32Array.from(xs) }; };
  const correction = { sideways: () => 0, upDown: () => 0, uprights: { lines: [200, 600, 1000, 1400].map(upright), onLeft: { lines: [], ends: [] }, onRight: { lines: [], ends: [] } } };
  const wordLines = [800, 1100, 1400, 1700, 2000, 2200].map(row => { const readings = []; for (let x = 200; x <= 1400; x += 20) readings.push({ x, y: row }); return { readings, row, left: 200, right: 1400, height: 12 }; });
  // one staff: five level lines, too few; the lines of words are taken as well, and it says so
  let said = [];
  const fewStaves = cameraRespacing({ found: { staffReadings: staffReadings([300]), wordLines }, correction, toFlat, map: toFlat, toPhoto }, text => said.push(text));
  assert.ok(fewStaves && fewStaves.stats.withWords, `the page model was not used with the lines of words: ${said.join('; ')}`);
  assert.ok(said.some(text => /trying again with the lines of words/.test(text)));
  assert.ok(fewStaves.stats.levelLines >= 11, `${fewStaves.stats.levelLines} level lines`);
  // three staves down the page: enough, so the lines of words are not taken
  said = [];
  const manyStaves = cameraRespacing({ found: { staffReadings: staffReadings([300, 1000, 1700]), wordLines }, correction, toFlat, map: toFlat, toPhoto }, text => said.push(text));
  assert.ok(manyStaves && !manyStaves.stats.withWords && manyStaves.stats.levelLines === 15, `${manyStaves && manyStaves.stats.levelLines} level lines`);
  assert.ok(!said.some(text => /lines of words/.test(text)));
});

test('the lines that start the systems on the shared left margin count as one long line, and so do those that end them', () => {
  const { toFlat, toPhoto } = stillMaps(800, 1200);
  const line = (column, from, to) => { const rows = [], xs = []; for (let row = from; row <= to; row++) { rows.push(row); xs.push(column); } return { rows: Float32Array.from(rows), xs: Float32Array.from(xs) }; };
  // three systems: each a start line at 100, a barline at 400 and an end line at 700; the third system's staff has no end line
  const lines = [line(100, 100, 200), line(400, 100, 200), line(700, 100, 200), line(100, 500, 600), line(400, 500, 600), line(700, 500, 600), line(100, 900, 1000), line(400, 900, 1000)];
  const ends = [{ system: 2, right: 700, rowsRight: [900, 925, 950, 975, 1000] }];
  const staffReadings = []; for (let number = 0; number < 5; number++) for (let x = 100; x <= 700; x += 8) staffReadings.push({ x, y: 100 + 25 * number + 0.5, row: 100 + 25 * number, staff: 0, line: number });
  const correction = { sideways: () => 2, upDown: (x, y) => -0.5, uprights: { lines, onLeft: { lines: [0, 3, 6], ends: [] }, onRight: { lines: [2, 5], ends } } };
  const { level, upright } = linesForCamera({ staffReadings }, correction, toFlat, toPhoto);
  assert.equal(level.length, 5, 'the staff\'s five lines');
  assert.equal(upright.length, 5, 'three barlines, the left margin and the right margin');
  const reach = one => { let first = Infinity, last = -Infinity; for (let k = 1; k < one.on.length; k += 2) { first = Math.min(first, one.on[k]); last = Math.max(last, one.on[k]); } return last - first; };
  const long = upright.filter(one => reach(one) > 800);
  assert.equal(long.length, 2, 'the two margins run the length of the page');
  // a point is given where it is in the photo (the page as first drawn) and where the correction puts it
  assert.ok(Math.abs(level[0].seen[0] - 100) < 1e-3 && Math.abs(level[0].seen[1] - 100.5) < 1e-3, `seen at ${level[0].seen[0]}, ${level[0].seen[1]}`);
  assert.ok(Math.abs(level[0].on[0] - 102) < 1e-6 && Math.abs(level[0].on[1] - 100) < 1e-6);
  // with nothing moved sideways (no upright lines used) there are no upright lines to go by
  assert.equal(linesForCamera({ staffReadings }, { ...correction, uprights: null }, toFlat, toPhoto).upright.length, 0);
});

test('re-spacing goes into the map: level lines stay level, upright lines upright, and what lies beyond the page stays beyond it', () => {
  const pageW = 800, pageH = 1200, { toFlat } = stillMaps(pageW, pageH);
  // print belongs 2 in 100 farther along and 3 in 100 farther down than it is, about the page's middle
  const model = { back: { along: x => 400 + (x - 400) / 1.02, down: y => 600 + (y - 600) / 1.03 } };
  const map = respacedMap(toFlat, model), place = new Float32Array(2), other = new Float32Array(2);
  columnMapAt(map, 502, 909, place);
  assert.ok(Math.abs(place[0] - 500) < 0.01 && Math.abs(place[1] - 900) < 0.01, `the page's (502, 909) shows the print from (${place[0]}, ${place[1]}), should be (500, 900)`);
  for (const row of [0, 300, 1199]) { columnMapAt(map, 40, row, place); columnMapAt(map, 760, row, other); assert.ok(Math.abs(place[1] - other[1]) < 1e-3, 'a row of the page shows one row of the page before'); }
  for (const x of [0, 300, 799]) { columnMapAt(map, x, 10, place); columnMapAt(map, x, 1100, other); assert.ok(Math.abs(place[0] - other[0]) < 1e-3, 'a column of the page shows one column of the page before'); }
  // a page that is to shrink shows, at its edge, what lay beyond the old edge: beyond the flat picture, so paper
  const smaller = respacedMap(toFlat, { back: { along: x => 400 + (x - 400) * 1.05, down: y => 600 + (y - 600) * 1.05 } });
  columnMapAt(smaller, 0, 0, place); assert.ok(place[0] < -15 && place[1] < -25, `the corner shows (${place[0]}, ${place[1]})`);
  columnMapAt(smaller, pageW - 1, pageH - 1, place); assert.ok(place[0] > pageW + 15 && place[1] > pageH + 25);
  // a model that gives the re-spaced page its own size: the map is of that size, edge to edge
  const grown = respacedMap(toFlat, { pageW: 816, pageH: 1236, back: { along: x => x / 815 * 799, down: y => y / 1235 * 1199 } });
  assert.equal(grown.pageW, 816); assert.equal(grown.pageH, 1236);
  columnMapAt(grown, 815, 1235, place); assert.ok(Math.abs(place[0] - 799) < 0.01 && Math.abs(place[1] - 1199) < 0.01, `the new corner shows (${place[0]}, ${place[1]})`);
});

// The engine with the photo handed on (the phone path), as in joint-correction.test.mjs: the model's answer
// moves nothing, so the flat picture is the photo.
const [GRID_WIDTH, GRID_HEIGHT] = MODEL_INPUT.grid;
function still() {
  const values = new Float32Array(2 * GRID_WIDTH * GRID_HEIGHT);
  for (let row = 0; row < GRID_HEIGHT; row++) for (let column = 0; column < GRID_WIDTH; column++) { values[row * GRID_WIDTH + column] = (2 * column + 1) / GRID_WIDTH - 1; values[GRID_WIDTH * GRID_HEIGHT + row * GRID_WIDTH + column] = (2 * row + 1) / GRID_HEIGHT - 1; }
  return values;
}
async function throughTheEngine(photo, extra = {}) {
  const flat = await modelFlatten(photo.rgba, photo.width, photo.height, () => still(), { outH: photo.height });
  return processImage(flat.data, flat.w, flat.h, { profile: 'phone', parts: [[0, 1]], eraseColor: true, pageW: 9, pageH: 12, preflattened: true, source: { rgba: photo.rgba, w: photo.width, h: photo.height, map: flat.map }, ...extra })[0];
}
// The plain sheet (plain-sheet.mjs) as a camera held at a tilt photographs it.
function photographed(camera) {
  const flat = sheet(0), rgba = new Uint8Array(PHOTO_W * PHOTO_H * 4);
  for (let y = 0; y < PHOTO_H; y++) for (let x = 0; x < PHOTO_W; x++) {
    const [X, Y] = camera.back(x, y), o = (y * PHOTO_W + x) * 4; let value = 235;
    if (X >= 0 && Y >= 0 && X < flat.width - 1 && Y < flat.height - 1) {
      const c = Math.floor(X), r = Math.floor(Y), a = X - c, b = Y - r, i = (r * flat.width + c) * 4;
      value = (flat.rgba[i] * (1 - a) + flat.rgba[i + 4] * a) * (1 - b) + (flat.rgba[i + flat.width * 4] * (1 - a) + flat.rgba[i + flat.width * 4 + 4] * a) * b;
    }
    rgba[o] = rgba[o + 1] = rgba[o + 2] = value; rgba[o + 3] = 255;
  }
  return { rgba, width: PHOTO_W, height: PHOTO_H };
}
// Where the systems' first lines are down a finished page (the top line of each of its four systems), and where
// its barlines are along it: the rows and columns that are mostly ink.
function spacingOf(page) {
  const inkRows = [], inkColumns = [];
  for (let y = 0; y < page.H; y++) { let ink = 0; for (let x = 0; x < page.W; x++) if (page.buf[y * page.W + x] < 128) ink++; if (ink > 0.5 * page.W) inkRows.push(y); }
  const lines = []; for (const y of inkRows) { if (lines.length && y - lines[lines.length - 1].last <= 1) { lines[lines.length - 1].last = y; } else lines.push({ first: y, last: y }); }
  const rows = lines.map(line => (line.first + line.last) / 2);
  // barlines: columns with ink in the gap between the two staves of the first system
  const from = Math.round(rows[4] + 20), to = Math.round(rows[5] - 20);
  for (let x = 0; x < page.W; x++) { let ink = 0; for (let y = from; y <= to; y++) if (page.buf[y * page.W + x] < 128) ink++; if (ink > 0.8 * (to - from + 1)) inkColumns.push(x); }
  const bars = []; for (const x of inkColumns) { if (bars.length && x - bars[bars.length - 1].last <= 1) { bars[bars.length - 1].last = x; } else bars.push({ first: x, last: x }); }
  return { staffLines: rows.length, systems: [0, 10, 20, 30].map(k => rows[k]), barlines: bars.map(bar => (bar.first + bar.last) / 2) };
}
const gapsOf = values => values.slice(1).map((value, k) => value - values[k]);
const unevenness = values => { const gaps = gapsOf(values); return (Math.max(...gaps) - Math.min(...gaps)) / (gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length); };

test('drawn from a photo taken at a tilt, the page comes out evenly spaced; with camera: false it keeps the photo\'s uneven spacing', async () => {
  const photo = photographed(cameraOver({ nod: 5, swing: 3 }));
  const page = await throughTheEngine(photo), without = await throughTheEngine(photo, { camera: false });
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  assert.ok(page.straightened && page.camera, 'the joint correction and the page model both ran');
  assert.equal(without.camera, null, 'camera: false leaves the page model out');
  assert.equal(page.camera.lens, USUAL_LENS);
  assert.ok(Math.abs(page.camera.tilt - Math.acos(Math.cos(radians(5)) * Math.cos(radians(3))) * 180 / Math.PI) < 0.3, `the camera was 5.8 degrees off; found ${page.camera.tilt.toFixed(2)}`);
  const spaced = spacingOf(page), unspaced = spacingOf(without);
  assert.equal(spaced.staffLines, 40); assert.equal(spaced.barlines.length, 5);
  assert.equal(unspaced.staffLines, 40); assert.equal(unspaced.barlines.length, 5);
  // on the sheet the systems are 700 apart and the barlines 500 apart
  assert.ok(unevenness(unspaced.systems) > 0.02, `without the model the systems are ${(100 * unevenness(unspaced.systems)).toFixed(2)} in 100 uneven`);
  assert.ok(unevenness(spaced.systems) < 0.004, `the systems are still ${(100 * unevenness(spaced.systems)).toFixed(2)} in 100 uneven`);
  assert.ok(unevenness(unspaced.barlines) > 0.01, `without the model the barlines are ${(100 * unevenness(unspaced.barlines)).toFixed(2)} in 100 uneven`);
  assert.ok(unevenness(spaced.barlines) < 0.004, `the barlines are still ${(100 * unevenness(spaced.barlines)).toFixed(2)} in 100 uneven`);
  const shape = gapsOf(spaced.systems)[0] / gapsOf(spaced.barlines)[0];
  assert.ok(Math.abs(shape / 1.4 - 1) < 0.005, `height against width is ${shape.toFixed(4)}, on the sheet 1.4`);
  // the page's height follows the re-spacing (the photo's far end was squeezed), its width stays, and the page says so
  assert.equal(page.W, without.W);
  assert.deepEqual(page.camera.to, [page.W, page.H]); assert.deepEqual(page.camera.from, [without.W, without.H]);
  assert.ok(page.H !== without.H, 'a page re-spaced this much does not keep its height');
  assert.equal(page.buf.length, page.W * page.H);
  // the lens the caller hands in is the one that is used
  const told = await throughTheEngine(photo, { lens: 35 });
  assert.equal(told.camera.lens, 35);
  assert.ok(Math.abs(told.camera.tilt - page.camera.tilt) > 0.5, 'another lens length, another camera');
});

test('a sheet photographed square on comes out the same with the page model as without', async () => {
  const page = await throughTheEngine(sheet(0)), without = await throughTheEngine(sheet(0), { camera: false });
  assert.ok(page.camera && page.camera.tilt < 0.2, `tilt ${page.camera && page.camera.tilt}`);
  assert.ok(page.camera.largestAlong < 1 && page.camera.largestDown < 1, `moved by ${page.camera.largestAlong.toFixed(2)} and ${page.camera.largestDown.toFixed(2)} px`);
  const inkAt = (other, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (other.buf[(y + dy) * other.W + x + dx] < 128) return true; return false; };
  let apart = 0, ink = 0;
  for (let y = 1; y < page.H - 1; y++) for (let x = 1; x < page.W - 1; x++) for (const [one, other] of [[page, without], [without, page]]) if (one.buf[y * one.W + x] < 128) { ink++; if (!inkAt(other, x, y)) apart++; }
  assert.ok(ink > 1000 && apart < 0.01 * ink, `${apart} of ${ink} ink pixels are more than a pixel from the page without the model`);
});
