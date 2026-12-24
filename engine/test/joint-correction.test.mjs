// joint-correction.test.mjs — the joint correction (docs/ENGINE-PLAN.md, Milestone 2): finding the lines
// (src/find-lines.js), working out the correction (src/solve-page.js), and the engine's use of them when it
// draws the page from the photo. Made-up pages only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLines, straightFit } from '../src/find-lines.js';
import { solveCorrection, correctedMap } from '../src/solve-page.js';
import { leastSquares } from '../src/least-squares.js';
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
  // two extras wished equal: the second, tied to nothing else, takes the first one's value
  const tied = leastSquares(1, 0, 2);
  tied.add([0, 1], 4); tied.add([0, 1], 0, 1, 0, -1); tied.tie(0, 1);
  const both = tied.solve();
  assert.ok(Math.abs(both.extras[0] - 4) < 1e-6 && Math.abs(both.extras[1] - 4) < 1e-6, `${both.extras[0]} and ${both.extras[1]} should both be 4`);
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
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
  let worst = 0;
  for (const reading of lines.staffReadings) worst = Math.max(worst, Math.abs(reading.y + correction.upDown(reading.x, reading.y) - reading.row));
  assert.ok(worst < 0.4, `a staff line is still ${worst.toFixed(2)} px off its row`);
  assert.ok(Math.abs(correction.upDown(1400, staves[0].rows[2] + droop(1400)) + droop(1400)) < 1.2, 'the droop is taken out');
});

// Three systems of two staves with upright lines; each system begins and ends at the columns given.
function marginPage(begins, ends) {
  const made = blankPage(), tops = [[300, 520], [1000, 1220], [1700, 1920]];
  tops.forEach((pair, system) => {
    const left = begins[system], right = ends[system];
    for (const top of pair) for (let line = 0; line < 5; line++) made.level(() => top + line * SPACE, left, right);
    for (const bar of [left, left + 0.35 * (right - left), left + 0.7 * (right - left), right - THICK]) made.upright(() => bar, pair[0], pair[1] + 4 * SPACE + THICK - 1);
  });
  return { page: made.page, staves: tops.flat().map((top, index) => ({ rows: [0, 1, 2, 3, 4].map(line => top + line * SPACE + THICK / 2 - 0.5), left: begins[index >> 1], right: ends[index >> 1] })) };
}
// where each staff's left and right ends land once the correction has moved them
function endsAfter(lines, correction) {
  return lines.staffEnds.map(end => ({ system: end.system, left: end.left + correction.sideways(end.left, end.rowsLeft[2]), right: end.right + correction.sideways(end.right, end.rowsRight[2]) }));
}

test('where each staff begins and ends is read from its lines', () => {
  const { page, staves } = marginPage([160, 190, 140], [1440, 1440, 1410]);
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  assert.equal(lines.staffEnds.length, 6);
  lines.staffEnds.forEach((end, index) => {
    assert.ok(Math.abs(end.left - staves[index].left) <= 1.5 && Math.abs(end.right - (staves[index].right)) <= 1.5, `staff ${index} read as ${end.left} to ${end.right}, drawn ${staves[index].left} to ${staves[index].right}`);
    assert.equal(end.rowsLeft.length, 5);
  });
});

test('a staff whose lines seem to run on past its start line (onto a brace) still begins at that line', () => {
  // just left of the second system's start line, a little ink on each line of its upper staff, 5 px away: followed
  // from the middle of the staff, the lines seem to run on across it; followed along from near the end, they stop
  const { page, staves } = marginPage([160, 160, 160], [1440, 1440, 1440]);
  for (const row of staves[2].rows) for (let x = 143; x < 155; x++) for (let y = Math.round(row) - 1; y <= Math.round(row) + 1; y++) page[y * WIDTH + x] = 0;
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  assert.ok(lines.staffEnds[2].left !== null && Math.abs(lines.staffEnds[2].left - 160) <= 1.5, `the staff's left end was read as ${lines.staffEnds[2].left}, drawn at 160`);
  const starts = lines.uprights.filter(line => line.start && line.sure);
  assert.equal(starts.length, 3, 'each system has its start line');
  assert.ok(starts.every(line => line.staves === 2), 'followed through both staves');
});

test('systems that begin and end out of line with each other are brought onto shared margins', () => {
  // the second system begins 30 px late and the third 20 px early; the third also ends 30 px short
  const { page, staves } = marginPage([160, 190, 140], [1440, 1440, 1410]);
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
  assert.equal(correction.stats.systemsOnLeftMargin, 3); assert.equal(correction.stats.systemsOnRightMargin, 3);
  const after = endsAfter(lines, correction);
  for (const side of ['left', 'right']) {
    const spread = Math.max(...after.map(end => end[side])) - Math.min(...after.map(end => end[side]));
    assert.ok(spread < 2, `the ${side} ends still lie ${spread.toFixed(1)} px apart (30 to 50 px as drawn)`);
  }
  // and every line is still upright: the barlines inside a system moved with it, evenly
  for (const line of lines.uprights.filter(candidate => candidate.sure)) {
    const moved = Array.from(line.xs, (x, k) => x + correction.sideways(x, line.rows[k]));
    assert.ok(Math.max(...moved) - Math.min(...moved) < 0.8);
  }
  const inner = lines.uprights.filter(line => line.sure && line.system === lines.systemOf[2]).map(line => line.xs[0] + correction.sideways(line.xs[0], line.rows[0])).sort((a, b) => a - b);
  assert.ok(Math.abs((inner[1] - inner[0]) / (inner[3] - inner[0]) - 0.35) < 0.01, 'a barline 35% of the way along its system is still 35% of the way along');
});

test('a first system that is set in, and a last system that ends early, are left as they are', () => {
  // set in by six staff spaces; ending eight staff spaces early: both meant, as a piece's first line and its last
  const { page, staves } = marginPage([160 + 6 * SPACE, 160, 170], [1440, 1430, 1440 - 8 * SPACE]);
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
  assert.equal(correction.stats.systemsOnLeftMargin, 2); assert.equal(correction.stats.systemsOnRightMargin, 2);
  const after = endsAfter(lines, correction);
  assert.ok(Math.abs(after[2].left - after[4].left) < 2 && Math.abs(after[0].right - after[2].right) < 2, 'the systems that share a margin are brought onto it');
  assert.ok(after[0].left - after[2].left > 5 * SPACE, `the first system is still set in (by ${(after[0].left - after[2].left).toFixed(0)} px, drawn ${6 * SPACE})`);
  assert.ok(after[2].right - after[4].right > 7 * SPACE, `the last system still ends early (by ${(after[2].right - after[4].right).toFixed(0)} px, drawn ${8 * SPACE})`);
});

test('a dent that pushes one system\'s end out does not make the systems next to it look short', () => {
  // a finger beside the second system pushed its right end out by five staff spaces; the first and third still
  // end where they should, and all three belong on one margin
  const { page, staves } = marginPage([160, 160, 160], [1440, 1440 + 5 * SPACE, 1445]);
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
  assert.equal(correction.stats.systemsOnRightMargin, 3);
  const after = endsAfter(lines, correction), spread = Math.max(...after.map(end => end.right)) - Math.min(...after.map(end => end.right));
  assert.ok(spread < 2, `the right ends still lie ${spread.toFixed(1)} px apart (80 px as drawn)`);
});

test('the line that ends a system is one line, even where a dent has pushed one staff\'s end aside', () => {
  // The middle system's upper staff runs on 30 px too far, and the piece of the end line in it leans, as beside a
  // finger holding the page down; its lower staff ends where it should. The two pieces of the end line do not
  // meet, and no ink joins them through the gap.
  const made = blankPage(), tops = [[300, 520], [1000, 1220], [1700, 1920]], out = 30, lean = 0.1;
  tops.forEach((pair, system) => {
    pair.forEach((top, which) => {
      const right = system === 1 && which === 0 ? RIGHT + out : RIGHT;
      for (let line = 0; line < 5; line++) made.level(() => top + line * SPACE, LEFT, right);
      if (system === 1) made.upright(y => right - THICK + (which === 0 ? lean * (y - (top + 2 * SPACE)) : 0), top, top + 4 * SPACE + THICK - 1);   // the end line, staff by staff
    });
    for (const bar of system === 1 ? [LEFT, 600, 1020] : [LEFT, 600, 1020, RIGHT - THICK]) made.upright(() => bar, pair[0], pair[1] + 4 * SPACE + THICK - 1);
  });
  const staves = tops.flat().map((top, index) => ({ rows: [0, 1, 2, 3, 4].map(line => top + line * SPACE + THICK / 2 - 0.5), left: LEFT, right: index === 2 ? RIGHT + out : RIGHT }));
  const lines = findLines(made.page, WIDTH, HEIGHT, given(staves));
  const endLine = lines.uprights.find(line => line.system === lines.systemOf[2] && !line.start && line.xs[line.xs.length - 1] > RIGHT - 20);
  assert.ok(endLine && endLine.sure && endLine.staves === 2, 'the end line of the dented system is followed through both its staves');
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
  const moved = Array.from(endLine.xs, (x, k) => x + correction.sideways(x, endLine.rows[k]));   // (the plan's bar for a step between staves is 2 px)
  assert.ok(Math.max(...moved) - Math.min(...moved) < 2, `the end line still spreads over ${(Math.max(...moved) - Math.min(...moved)).toFixed(1)} px (${out} px as drawn)`);
  const after = endsAfter(lines, correction), spread = Math.max(...after.map(end => end.right)) - Math.min(...after.map(end => end.right));
  assert.ok(spread < 3, `the staves' right ends still lie ${spread.toFixed(1)} px apart`);
  // the rest of the page is left alone: the other systems' lines stay upright where they were
  for (const line of lines.uprights.filter(candidate => candidate.sure && candidate.system !== lines.systemOf[2] && !candidate.start)) {
    const shifted = Array.from(line.xs, (x, k) => x + correction.sideways(x, line.rows[k]));
    assert.ok(Math.max(...shifted) - Math.min(...shifted) < 0.8);
  }
});

test('the correction stands every line of every system upright, each by its own amount', () => {
  const { page, staves } = leaningPage();
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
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
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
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
  // without the correction (joint: false) nothing stands them upright: the page keeps the lean it was photographed with
  const without = await throughTheEngine(sheet(0.02), { joint: false });
  assert.equal(without.straightened, null);
  assert.ok(barlineLean(without).middle > 0.015, `without the correction the barlines lean ${barlineLean(without).middle.toFixed(4)} px per px (0.02 as photographed)`);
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

test('the working copy is cleaned only as far as its lines need; the page that is kept is cleaned in full', async () => {
  // A leaning sheet with specks in its top margin (dots of ink three pixels wide, far from any print).
  const speckled = () => {
    const photo = sheet(0.02);
    for (let x = 300; x <= 2100; x += 150) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 3; dx++) {
      const i = ((150 + dy) * photo.width + x + dx) * 4; photo.rgba[i] = photo.rgba[i + 1] = photo.rgba[i + 2] = 25;
    }
    return photo;
  };
  const page = await throughTheEngine(speckled()), full = await throughTheEngine(speckled(), { fullWorkingCopy: true });
  assert.ok(page.once && page.straightened, 'the joint correction ran');
  // the same page whether the working copy was cleaned in part or in full (opt.fullWorkingCopy, for comparing)
  assert.equal(page.W, full.W); assert.equal(page.H, full.H);
  assert.deepEqual(page.buf, full.buf);
  assert.deepEqual(page.straightened, full.straightened);
  // and the specks are gone from the page that is kept: nothing dark above the first staff
  const firstStaff = Math.round(400 * page.H / 3200);
  let dark = 0; for (let y = 0; y < firstStaff - 40; y++) for (let x = 0; x < page.W; x++) if (page.buf[y * page.W + x] < 128) dark++;
  assert.equal(dark, 0, `${dark} dark pixels are left in the top margin`);
});

test('on a page already drawn nearly straight, a barline misread into a slur is set aside, not followed', () => {
  const { page, staves } = marginPage([160, 160, 160], [1440, 1440, 1440]);
  const lines = findLines(page, WIDTH, HEIGHT, given(staves));
  // one barline of the middle system read on into a slur that crosses it: its lower half drifts 60 px aside
  const misread = lines.uprights.find(line => line.sure && !line.start && line.system === lines.systemOf[2]);
  const top = Math.min(...misread.rows), bottom = Math.max(...misread.rows), half = (top + bottom) / 2;
  const xs = Float32Array.from(misread.xs, (x, k) => (misread.rows[k] > half ? x + 60 * (misread.rows[k] - half) / (bottom - half) : x));
  const uprights = lines.uprights.map(line => (line === misread ? { ...line, xs } : line));
  const tidy = solveCorrection(WIDTH, HEIGHT, SPACE, uprights, lines.staffReadings, lines.staffEnds, () => {}, [], [], { nearlyStraight: true });
  assert.ok(tidy.stats.uprightsSetAside >= 1, 'the misread line was used');
  assert.ok(tidy.stats.largestSideways < 3, `the print was moved ${tidy.stats.largestSideways.toFixed(1)} px after the misread line`);
});

// A staff that rises by 5 px at its left end, that end out of focus (each column smeared up and down), its first line with
// notes on it there.
function softEnd({ notes = false } = {}) {
  const made = blankPage(), rows = [0, 1, 2, 3, 4].map(line => 600 + line * SPACE), rise = x => (x < 560 ? 5 * ((560 - x) / 400) ** 2 : 0);
  for (const row of rows) made.level(x => row - rise(x), LEFT, RIGHT);
  for (const bar of [LEFT, 1020, RIGHT - THICK]) made.upright(() => bar, 600 - rise(bar), 600 + 4 * SPACE + THICK - 1);
  if (notes) for (let x = 200; x < 540; x += 26) for (let y = 596; y < 607; y++) for (let c = x; c < x + 18; c++) made.page[Math.round(y - rise(c)) * WIDTH + c] = 0;
  for (let x = LEFT - 20; x < 600; x++) {
    const column = Array.from({ length: 140 }, (_, k) => made.page[(570 + k) * WIDTH + x]);
    for (let k = 3; k < 137; k++) made.page[(570 + k) * WIDTH + x] = Math.round((column[k - 3] + 2 * column[k - 2] + 3 * column[k - 1] + 4 * column[k] + 3 * column[k + 1] + 2 * column[k + 2] + column[k + 3]) / 16);
  }
  return { page: made.page, staff: { rows: rows.map(row => row + THICK / 2 - 0.5), left: LEFT, right: RIGHT } };
}

test('a stretch of a staff that is out of focus is read too, and its bend comes out', () => {
  const { page, staff } = softEnd(), { staffReadings } = findLines(page, WIDTH, HEIGHT, given([staff]));
  const soft = staffReadings.filter(reading => reading.x < 560);
  for (let line = 0; line < 5; line++) assert.ok(soft.filter(reading => reading.line === line).length > 25, `line ${line}: ${soft.filter(reading => reading.line === line).length} readings in the soft stretch`);
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, [], staffReadings);
  for (const x of [200, 260, 340, 450]) {
    const rise = 5 * ((560 - x) / 400) ** 2, moved = correction.upDown(x, staff.rows[2] - rise);
    assert.ok(Math.abs(moved - rise) < 0.4, `at ${x}: moved ${moved.toFixed(2)} px, printed ${rise.toFixed(2)} px too high`);
  }
});

test('notes on one line are not taken for a soft photo: that line is not read there', () => {
  const { page, staff } = softEnd({ notes: true }), { staffReadings } = findLines(page, WIDTH, HEIGHT, given([staff]));
  const within = line => staffReadings.filter(reading => reading.line === line && reading.x > 210 && reading.x < 530).length;
  assert.equal(within(0), 0);
  assert.ok(within(2) > 25);
});

test('bare paper past the end of a staff is not taken for a soft photo', () => {
  // the staff's lines stop 200 px before the end that was handed in; beyond it only specks, as where a staff was lost from sight
  const made = blankPage(), rows = [0, 1, 2, 3, 4].map(line => 600 + line * SPACE);
  for (const row of rows) made.level(() => row, LEFT, RIGHT - 200);
  for (let x = RIGHT - 190; x < RIGHT; x++) for (let y = 590; y < 680; y++) if ((x * 7919 + y * 104729 + x * y * 31) % 97 < 8) made.page[y * WIDTH + x] = 60;
  const { staffReadings } = findLines(made.page, WIDTH, HEIGHT, [{ rows: rows.map(row => row + THICK / 2 - 0.5), left: LEFT, right: RIGHT }]);
  assert.ok(staffReadings.length > 500);
  assert.equal(staffReadings.filter(reading => reading.x > RIGHT - 195).length, 0);
});

test('a staff is followed as far as the correction may move it: two staff spaces, and more', () => {
  const made = blankPage(), rows = [0, 1, 2, 3, 4].map(line => 600 + line * SPACE), droop = x => (x > 700 ? 2.4 * SPACE * ((x - 700) / (RIGHT - 700)) ** 2 : 0);
  for (const row of rows) made.level(x => row + droop(x), LEFT, RIGHT);
  const { staffReadings } = findLines(made.page, WIDTH, HEIGHT, [{ rows: rows.map(row => row + THICK / 2 - 0.5), left: LEFT, right: RIGHT }]);
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, [], staffReadings);
  // (the staff as a whole may come to lie a pixel higher or lower; what counts is that it is level)
  const lies = [300, 700, 1000, 1200, 1400].map(x => droop(x) + correction.upDown(x, rows[2] + THICK / 2 - 0.5 + droop(x)));
  assert.ok(Math.max(...lies) - Math.min(...lies) < 0.5, `the staff's middle line lies at ${lies.map(at => at.toFixed(1))}`);
});
