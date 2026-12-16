// joint-correction.test.mjs — the joint correction (docs/ENGINE-PLAN.md, Milestone 2): finding the lines
// (src/find-lines.js), working out the correction (src/solve-page.js), and the engine's use of them when it
// draws the page from the photo. Made-up pages only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLines, straightFit } from '../src/find-lines.js';
import { leastSquares, solveCorrection, correctedMap } from '../src/solve-page.js';
import { columnMap, columnMapAt } from '../src/page-map.js';
import { processImage } from '../src/score-engine.js';
import { modelFlatten, MODEL_INPUT } from '../src/model-flatten.js';
import { sheet, barlineLean } from './plain-sheet.mjs';

const WIDTH = 1600, HEIGHT = 2300, SPACE = 16, THICK = 3, LEFT = 160, RIGHT = 1440;

// A made-up page, already clean (white paper, black print, soft edges to a fraction of a pixel).
function blankPage() {
  const page = new Uint8Array(WIDTH * HEIGHT).fill(255);
  const cover = (x, y, share) => { if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT && share > 0) page[y * WIDTH + x] = Math.min(page[y * WIDTH + x], Math.round(255 * (1 - Math.min(1, share)))); };
  const overlap = (pixel, from, to) => Math.max(0, Math.min(pixel + 1, to) - Math.max(pixel, from));
  return {
    page,
    // an upright stroke THICK wide from row y0 to y1, its left side at xAt(y)
    upright(xAt, y0, y1) { for (let y = Math.round(y0); y <= Math.round(y1); y++) { const x = xAt(y); for (let p = Math.floor(x) - 1; p <= Math.ceil(x + THICK) + 1; p++) cover(p, y, overlap(p, x, x + THICK)); } },
    // a level stroke THICK high from column x0 to x1, its top at yAt(x)
    level(yAt, x0, x1) { for (let x = Math.round(x0); x <= Math.round(x1); x++) { const y = yAt(x); for (let p = Math.floor(y) - 1; p <= Math.ceil(y + THICK) + 1; p++) cover(x, p, overlap(p, y, y + THICK)); } },
  };
}

// Three systems of two staves, each system's barlines leaning its own way; a long stem in the first staff; a
// bracket (curved) in the second. Returns the page, the staves' true rows, and each system's lean.
function leaningPage() {
  const made = blankPage(), leans = [0.02, -0.03, 0.01], tops = [[300, 520], [1000, 1220], [1700, 1920]], bars = [LEFT, 600, 1020, RIGHT - THICK], staves = [];
  tops.forEach((pair, system) => {
    const middle = (pair[0] + pair[1] + 4 * SPACE) / 2, at = x0 => y => x0 + leans[system] * (y - middle);
    for (const top of pair) {
      const rows = [0, 1, 2, 3, 4].map(line => top + line * SPACE);
      for (const row of rows) made.level(() => row, at(LEFT)(row), at(RIGHT)(row));
      staves.push({ rows: rows.map(row => row + THICK / 2 - 0.5), left: LEFT, right: RIGHT, system });   // the rows of the lines' middles
    }
    for (const bar of bars) made.upright(at(bar), pair[0], pair[1] + 4 * SPACE + THICK - 1);   // through both staves and the gap
  });
  made.upright(() => 800, 300, 300 + 5.5 * SPACE);                                                  // a stem: runs on below its staff
  made.upright(y => 400 + 6 * (1 - ((y - 552) / 34) ** 2), 520, 520 + 4 * SPACE + THICK - 1);         // a bracket: curved
  return { page: made.page, staves, leans };
}
const given = staves => staves.map(staff => ({ rows: staff.rows.slice(), left: staff.left, right: staff.right }));

test('least squares gives the exact answer of a small system, with an unknown tied to far-off ones', () => {
  // a = 1, b - a = 2, c - b = 3, and an extra unknown that must equal c: the answer is 1, 3, 6 and 6
  const system = leastSquares(3, 1, 1);
  system.add([0, 1], 1); system.add([0, -1, 1, 1], 2); system.add([1, -1, 2, 1], 3); system.add([2, 1], 0, 1, 0, -1);
  const answer = system.solve();
  for (const [got, want] of [[answer.main[0], 1], [answer.main[1], 3], [answer.main[2], 6], [answer.extras[0], 6]]) assert.ok(Math.abs(got - want) < 1e-6, `${got} should be ${want}`);
});

test('every barline and system line is found as one line through its system, with its lean; a stem and a bracket are not', () => {
  const { page, staves, leans } = leaningPage();
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  assert.deepEqual(lines.systemOf.map((system, index) => lines.systemOf.indexOf(system) === index ? 1 : 0), [1, 0, 1, 0, 1, 0], 'three systems of two staves');
  const sure = lines.uprights.filter(line => line.sure);
  assert.equal(sure.length, 12, `${sure.length} sure lines, not 12`);
  assert.equal(sure.filter(line => line.start).length, 3, 'one starting line per system');
  for (const line of sure) {
    assert.equal(line.staves, 2);
    const system = line.rows[0] < 800 ? 0 : line.rows[0] < 1500 ? 1 : 2, fit = straightFit(Array.from(line.rows), Array.from(line.xs));
    assert.ok(Math.abs(fit.slope - leans[system]) < 0.002, `a line of system ${system} was read as leaning ${fit.slope.toFixed(4)}, drawn ${leans[system]}`);
    assert.ok(line.rows.length > 2.5 * 4 * SPACE, 'read in both staves and in the gap between them');
  }
  const stem = lines.uprights.find(line => Math.abs(line.xs[0] - 801) < 6);
  assert.ok(stem && !stem.sure && stem.staves === 1, 'the stem is seen in one staff only, so it is not counted as a barline');
  assert.ok(!lines.uprights.some(line => Math.abs(line.xs[0] - 404) < 12), 'the curved bracket is not taken for a line');
});

test('a staff row the engine got wrong is put right from the page, and a staff it missed is found', () => {
  const { page, staves } = leaningPage();
  const handed = given(staves.slice(0, 5));      // the last staff was not traced
  handed[1].rows[2] -= 7;                         // and one line of the second staff was traced along something else
  const lines = findLines(page, WIDTH, HEIGHT, handed);
  assert.equal(lines.staves.length, 6);
  assert.deepEqual(lines.staves.map(staff => !!staff.missed), [false, false, false, false, false, true]);
  lines.staves.forEach((staff, index) => staff.rows.forEach((row, line) => assert.ok(Math.abs(row - staves[index].rows[line]) < 0.7, `staff ${index} line ${line} at ${row.toFixed(1)}, drawn at ${staves[index].rows[line]}`)));
  assert.equal(lines.uprights.filter(line => line.sure && line.staves === 2).length, 12, 'the missed staff takes its place in its system');
});

test('two staves missed in one stretch of the page are both found', () => {
  const { page, staves } = leaningPage();
  const lines = findLines(page, WIDTH, HEIGHT, given(staves.slice(2)));   // the first system was not traced at all
  assert.deepEqual(lines.staves.map(staff => !!staff.missed), [true, true, false, false, false, false]);
  lines.staves.forEach((staff, index) => assert.ok(Math.abs(staff.rows[0] - staves[index].rows[0]) < 0.7 && Math.abs(staff.rows[4] - staves[index].rows[4]) < 0.7, `staff ${index} at ${staff.rows[0].toFixed(1)}`));
});

test('a staff that droops far toward one end is followed there, and the correction levels it', () => {
  // the first staff's right third droops by up to 12 px, three quarters of the gap between two lines: read at
  // their rows alone, each line there would be taken for its neighbor
  const made = blankPage(), droop = x => (x > 1000 ? 12 * ((x - 1000) / (RIGHT - 1000)) ** 2 : 0), staves = [];
  [300, 520].forEach((top, index) => {
    const rows = [0, 1, 2, 3, 4].map(line => top + line * SPACE);
    for (const row of rows) made.level(x => row + (index === 0 ? droop(x) : 0), LEFT, RIGHT);
    staves.push({ rows: rows.map(row => row + THICK / 2 - 0.5), left: LEFT, right: RIGHT });
  });
  const lines = findLines(made.page, WIDTH, HEIGHT, given(staves));
  const farOut = lines.staffReadings.filter(reading => reading.staff === 0 && reading.x > 1380);
  assert.ok(farOut.length >= 20, `only ${farOut.length} readings where the staff droops`);
  for (const reading of farOut) assert.ok(Math.abs(reading.y - (staves[0].rows[reading.line] + droop(reading.x))) < 0.6, `line ${reading.line} at column ${reading.x} read at ${reading.y.toFixed(1)}, it is at ${(staves[0].rows[reading.line] + droop(reading.x)).toFixed(1)}`);
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings);
  let worst = 0;
  for (const reading of lines.staffReadings) worst = Math.max(worst, Math.abs(reading.y + correction.upDown(reading.x, reading.y) - reading.row));
  assert.ok(worst < 0.4, `a staff line is still ${worst.toFixed(2)} px off its row`);
  assert.ok(Math.abs(correction.upDown(1400, staves[0].rows[2] + droop(1400)) + droop(1400)) < 1.2, 'the droop is taken out');
});

test('the correction stands every line of every system upright, each by its own amount', () => {
  const { page, staves } = leaningPage();
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings);
  assert.equal(correction.stats.uprightsUsed, 12); assert.equal(correction.stats.uprightsSetAside, 0);
  for (const line of lines.uprights.filter(candidate => candidate.sure)) {
    const moved = Array.from(line.xs, (x, k) => x + correction.sideways(x, line.rows[k]));
    const spread = Math.max(...moved) - Math.min(...moved);
    assert.ok(spread < 0.8, `a line still wanders over ${spread.toFixed(2)} px after the correction`);
  }
  // followed through the new map, the page comes out with upright lines: a point on a finished upright line reads from the leaning line
  const same = columnMap(WIDTH, HEIGHT), xs = new Float32Array(HEIGHT), ys = Float32Array.from({ length: HEIGHT }, (_, row) => row);
  for (let x = 0; x < WIDTH; x++) if (same.wants(x)) { xs.fill(x); same.take(x, xs, ys, 1, 0); }
  const map = correctedMap(same, correction), place = new Float32Array(2);
  const line = lines.uprights.find(candidate => candidate.sure && !candidate.start && candidate.rows[0] > 900 && candidate.rows[0] < 1100), first = 5, last = line.rows.length - 6;
  const column = (line.xs[first] + correction.sideways(line.xs[first], line.rows[first]) + line.xs[last] + correction.sideways(line.xs[last], line.rows[last])) / 2;
  for (const k of [first, last]) { columnMapAt(map, column, Math.round(line.rows[k]), place); assert.ok(Math.abs(place[0] - line.xs[k]) < 0.6, `finished column ${column.toFixed(1)} at row ${line.rows[k]} reads from ${place[0].toFixed(1)}, the line is at ${line.xs[k].toFixed(1)}`); }
});

test('staff lines that sag or sit unevenly are put level and evenly spaced', () => {
  const made = blankPage(), tops = [300, 520, 1000], sag = x => 2.5 * Math.sin(Math.PI * (x - LEFT) / (RIGHT - LEFT)), staves = [];
  tops.forEach((top, index) => {
    const rows = [0, 1, 2, 3, 4].map(line => top + line * SPACE);
    rows.forEach((row, line) => made.level(x => row + (index === 0 ? sag(x) : 0) + (index === 1 && line === 3 ? 1.5 : 0), LEFT, RIGHT));   // the first staff sags; one line of the second sits low
    staves.push({ rows: rows.map(row => row + THICK / 2 - 0.5), left: LEFT, right: RIGHT });
  });
  const lines = findLines(made.page, WIDTH, HEIGHT, given(staves));
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings);
  assert.ok(correction, 'staff lines alone are enough to go by');
  let worst = 0;
  for (const reading of lines.staffReadings) worst = Math.max(worst, Math.abs(reading.y + correction.upDown(reading.x, reading.y) - reading.row));
  assert.ok(worst < 0.35, `a staff line is still ${worst.toFixed(2)} px off its row`);
  // where each line is meant to be: the first staff's lines on their level rows, the second staff's five rows evenly spaced
  for (const staff of [0, 1]) {
    const rows = [0, 1, 2, 3, 4].map(line => lines.staffReadings.find(reading => reading.staff === staff && reading.line === line).row);
    for (let line = 1; line < 5; line++) assert.ok(Math.abs(rows[line] - rows[line - 1] - (rows[4] - rows[0]) / 4) < 0.01, 'evenly spaced');
    if (staff === 0) assert.ok(Math.abs(rows[0] - staves[0].rows[0]) < 1.8, 'near where the line runs');
  }
  // the sagging line is made level about its own middle height: its middle is lifted, its ends lowered, 2.5 px apart less the ends' own small sag
  const lift = correction.upDown(LEFT + 40, staves[0].rows[2]) - correction.upDown(800, staves[0].rows[2] + 2.5);
  assert.ok(Math.abs(lift - (2.5 - sag(LEFT + 40))) < 0.4, `the middle of the sagging staff is lifted ${lift.toFixed(2)} px against its ends`);
  assert.ok(Math.abs(correction.upDown(800, staves[2].rows[2])) < 0.2, 'a staff that is level already is left alone');
});

// The engine with the photo handed on (the phone path): the model's answer here moves nothing, so the flat
// picture is the photo, and the joint correction has all the straightening to do.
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

test('drawn from the photo, a skewed sheet comes out with its barlines upright', async () => {
  const page = await throughTheEngine(sheet(0.02));   // about 1.1 degrees
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  assert.ok(page.once && page.straightened, 'the joint correction ran');
  assert.equal(page.straightened.uprightsUsed, 20, 'five lines in each of four systems');
  const lean = barlineLean(page);
  assert.ok(lean.count >= 16, `found only ${lean.count} barlines`);
  // (this coarse measure reads soft-edged lines to about 0.004; the solver's own test above is the exact one)
  assert.ok(lean.middle < 0.005, `the barlines still lean ${lean.middle.toFixed(4)} px per px (0.02 as photographed)`);
  const old = await throughTheEngine(sheet(0.02), { joint: false });   // the way it was before: row stretch and barline step
  assert.equal(old.straightened, null);
});

test('drawn from the photo, a sheet that is straight already stays as it is', async () => {
  const page = await throughTheEngine(sheet(0)), plain = await throughTheEngine(sheet(0), { joint: false });
  assert.ok(barlineLean(page).middle < 0.001);
  assert.ok(page.straightened.largestSideways < 1 && page.straightened.largestUpDown < 1, `moved by ${page.straightened.largestSideways.toFixed(2)} and ${page.straightened.largestUpDown.toFixed(2)} px`);
  // the same print in the same places, to within a pixel: ink on one page has ink beside it on the other
  const inkAt = (other, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (other.buf[(y + dy) * other.W + x + dx] < 128) return true; return false; };
  let apart = 0, ink = 0;
  for (let y = 1; y < page.H - 1; y++) for (let x = 1; x < page.W - 1; x++) for (const [one, other] of [[page, plain], [plain, page]]) if (one.buf[y * one.W + x] < 128) { ink++; if (!inkAt(other, x, y)) apart++; }
  assert.ok(ink > 1000 && apart < 0.01 * ink, `${apart} of ${ink} ink pixels are more than a pixel from the page without the correction`);
});
