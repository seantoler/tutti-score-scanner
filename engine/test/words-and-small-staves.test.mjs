// words-and-small-staves.test.mjs — lines of words as level guides (src/word-lines.js, and their use in
// src/solve-page.js), and staves unlike the others: a smaller one (a teacher's duet) and a shorter one beside a
// picture (src/find-lines.js). Made-up pages only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLines } from '../src/find-lines.js';
import { findWordLines } from '../src/word-lines.js';
import { footCurve } from '../src/foot-curve.js';
import { solveCorrection } from '../src/solve-page.js';
import { processImage } from '../src/score-engine.js';
import { modelFlatten, MODEL_INPUT } from '../src/model-flatten.js';

const WIDTH = 1600, HEIGHT = 2300, SPACE = 16, THICK = 3, LEFT = 160, RIGHT = 1440;

// A made-up page, already clean (white paper, black print, soft edges to a fraction of a pixel).
function blankPage(width = WIDTH, height = HEIGHT) {
  const page = new Uint8Array(width * height).fill(255);
  const cover = (x, y, share) => { if (x >= 0 && x < width && y >= 0 && y < height && share > 0) page[y * width + x] = Math.min(page[y * width + x], Math.round(255 * (1 - Math.min(1, share)))); };
  const overlap = (pixel, from, to) => Math.max(0, Math.min(pixel + 1, to) - Math.max(pixel, from));
  return {
    page,
    // a level stroke `thick` high from column x0 to x1, its top at yAt(x)
    level(yAt, x0, x1, thick = THICK) { for (let x = Math.round(x0); x <= Math.round(x1); x++) { const y = yAt(x); for (let p = Math.floor(y) - 1; p <= Math.ceil(y + thick) + 1; p++) cover(x, p, overlap(p, y, y + thick)); } },
    // a letter: a block `wide` across, standing on `foot` (a fraction of a pixel) and `tall` high, hanging `below` under it
    letter(x0, foot, wide, tall, below = 0) { for (let x = x0; x < x0 + wide; x++) for (let p = Math.floor(foot - tall) - 1; p <= Math.ceil(foot + below) + 1; p++) cover(x, p, overlap(p, foot - tall, foot + below)); },
  };
}

// A line of words standing on footAt(x), from column `from` to `to`: words of 3 to 6 letters, some letters
// taller (capitals), every seventh one hanging below the line by 3 to 7 px (as g, p or y do). Returns where each letter that
// stands on the line has its foot: [{ x, foot }].
function wordsAlong(made, footAt, from, to, { short = 11, tall = 16 } = {}) {
  const standing = []; let x = from, count = 0;
  while (x < to - 40) {
    const letters = 3 + (count % 4);
    for (let k = 0; k < letters && x < to; k++, count++) {
      const wide = 7 + (count % 3), middle = x + (wide - 1) / 2, foot = footAt(middle);
      if (count % 7 === 3) made.letter(x, foot, wide, short, 3 + (count % 5));
      else { made.letter(x, foot, wide, count % 5 === 0 ? tall : short); standing.push({ x: middle, foot }); }
      x += wide + 3;
    }
    x += 12;   // between words
  }
  return standing;
}

function staffAt(made, top, left, right, gap, rows = []) {
  for (let line = 0; line < 5; line++) { const row = top + line * gap; made.level(() => row, left, right); rows.push(row + THICK / 2 - 0.5); }
  return { rows, left, right };
}

test('a smaller staff (a teacher\'s duet) and a shorter, larger one beside a picture are found; close parallel lines in a picture are not', () => {
  const made = blankPage(), main = [];
  for (const top of [700, 1000, 1300]) main.push(staffAt(made, top, LEFT, RIGHT, SPACE));
  const small = staffAt(made, 1700, LEFT + 40, RIGHT, 0.7 * SPACE);           // a duet, 7 in 10 of the size
  const short = staffAt(made, 250, LEFT, 720, 1.25 * SPACE);                    // a few bars, larger, beside a picture
  for (let k = 0; k < 14; k++) made.level(() => 230 + 7 * k, 860, RIGHT, 2);    // the picture: close lines, as in a print's shading
  const lines = findLines(made.page, WIDTH, HEIGHT, main.map(staff => ({ rows: staff.rows.slice(), left: staff.left, right: staff.right })));
  assert.equal(lines.staves.length, 5, `${lines.staves.length} staves, not 5: the picture's lines were taken for one, or a staff was missed`);
  const found = row => lines.staves.find(staff => Math.abs(staff.rows[0] - row) < 4);
  for (const [want, name] of [[small, 'the smaller staff'], [short, 'the shorter staff']]) {
    const staff = found(want.rows[0]);
    assert.ok(staff && staff.missed, `${name} was not found`);
    staff.rows.forEach((row, line) => assert.ok(Math.abs(row - want.rows[line]) < 0.7, `${name}, line ${line}: at ${row.toFixed(1)}, drawn at ${want.rows[line]}`));
    assert.ok(Math.abs(staff.left - want.left) < SPACE && Math.abs(staff.right - want.right) < SPACE, `${name} runs ${staff.left}-${staff.right}, drawn ${want.left}-${want.right}`);
  }
  assert.ok(Math.abs(found(small.rows[0]).space - 0.7 * SPACE) < 0.3, 'the smaller staff keeps its own size');
  assert.ok(lines.staffReadings.some(reading => Math.abs(reading.y - small.rows[2]) < 1), 'the smaller staff\'s lines are read, to be brought level');
  // the shorter staff is kept off the shared margins (it is set where the picture beside it leaves room); the
  // smaller one is not (in print a teacher's duet begins and ends on the margins, as the other staves do)
  const shorter = lines.staves.indexOf(found(short.rows[0])), smaller = lines.staves.indexOf(found(small.rows[0]));
  assert.ok(lines.staves[shorter].short && !lines.staves[smaller].short);
  lines.staves.forEach((staff, index) => assert.equal(lines.staffEnds[index].left === null, index === shorter, `staff ${index}'s left end ${index === shorter ? 'should not' : 'should'} count for the margin`));
  assert.equal(lines.staves.filter(staff => staff.unlike).length, 2);
});

// Four staves, each a system of its own, standing on shared margins (a start line at LEFT, barlines, an end line
// at RIGHT); with `duet`, a smaller staff below whose lines and start line begin `off` px in from the margin, as
// where the page curls toward the binding.
function pageOnMargins(duet, off = 2 * SPACE) {
  const made = blankPage(), staves = [];
  const upright = (x, from, to) => { for (let y = Math.round(from); y <= Math.round(to); y++) for (let t = 0; t < THICK; t++) made.page[y * WIDTH + x + t] = 0; };
  for (const top of [300, 600, 900, 1200]) {
    staves.push(staffAt(made, top, LEFT, RIGHT, SPACE));
    for (const x of [LEFT, 600, 1000, RIGHT - THICK]) upright(x, top, top + 4 * SPACE + THICK - 1);
  }
  if (duet) {
    const gap = 0.7 * SPACE, top = 1600;
    staffAt(made, top, LEFT + off, RIGHT, gap);
    for (const x of [LEFT + off, 600, 1000, RIGHT - THICK]) upright(x, top, top + 4 * gap + THICK - 1);
  }
  return { made, staves };
}

test('a smaller staff whose start is off the margin is brought onto it, and the usual staves\' margin stays where they put it', () => {
  const solved = duet => {
    const { made, staves } = pageOnMargins(duet);
    const lines = findLines(made.page, WIDTH, HEIGHT, staves.map(staff => ({ rows: staff.rows.slice(), left: staff.left, right: staff.right })));
    return { lines, correction: solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds) };
  };
  const alone = solved(false), withDuet = solved(true);
  const duet = withDuet.lines.staves.find(staff => staff.unlike);
  assert.ok(duet && !duet.short, 'the smaller staff is found, and is not a shorter one');
  assert.ok(withDuet.lines.staffEnds[withDuet.lines.staves.indexOf(duet)].follows, 'it follows the margins');
  const middle = (duet.rows[0] + duet.rows[4]) / 2, startAt = LEFT + 2 * SPACE + THICK / 2;
  const moved = withDuet.correction.sideways(startAt, middle);
  assert.ok(Math.abs(moved + 2 * SPACE) < 2, `its start line moves ${moved.toFixed(1)} px, not onto the margin (${-2 * SPACE})`);
  for (const top of [300, 600, 900, 1200]) {
    const row = top + 2 * SPACE, a = alone.correction ? alone.correction.sideways(LEFT, row) : 0, b = withDuet.correction.sideways(LEFT, row);
    assert.ok(Math.abs(a - b) < 0.5, `the staff at ${top} moves ${b.toFixed(2)} px at the margin with the duet there, ${a.toFixed(2)} without`);
  }
});

test('on a page already laid straight, a smaller staff that starts set apart from the margin stays where the paper has it', () => {
  const { made, staves } = pageOnMargins(true);
  const lines = findLines(made.page, WIDTH, HEIGHT, staves.map(staff => ({ rows: staff.rows.slice(), left: staff.left, right: staff.right })));
  const duet = lines.staves.find(staff => staff.unlike), middle = (duet.rows[0] + duet.rows[4]) / 2, startAt = LEFT + 2 * SPACE + THICK / 2;
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds, () => {}, [], [], { nearlyStraight: true });
  const moved = correction ? correction.sideways(startAt, middle) : 0;
  assert.ok(Math.abs(moved) < 1, `its start line, two staff spaces in, was moved ${moved.toFixed(1)} px`);
});

test('letters standing on one line are found as a line of words, letters that hang below it are passed over, and its feet are read to a fraction of a pixel', () => {
  const made = blankPage(), footAt = x => 600.3 + 3 * Math.sin(x / 250);
  const standing = wordsAlong(made, footAt, 200, 1400);
  wordsAlong(made, () => 640.6, 200, 700);                                      // a second, shorter line just below
  const lines = findWordLines(made.page, WIDTH, HEIGHT, [], SPACE);
  assert.equal(lines.length, 2, `${lines.length} lines of words, not 2`);
  const [first, second] = lines;
  assert.ok(first.left < 210 && first.right > 1340, `the first line runs ${first.left}-${first.right}`);
  assert.ok(first.readings.length >= 0.9 * standing.length, `${first.readings.length} of ${standing.length} letters read`);
  for (const reading of first.readings) {
    const near = standing.find(letter => Math.abs(letter.x - reading.x) < 1);
    assert.ok(near, `a letter that hangs below the line, at ${reading.x}, was read as standing on it`);
    assert.ok(Math.abs(reading.y - near.foot) < 0.35, `the foot at ${reading.x} read at ${reading.y.toFixed(2)}, drawn at ${near.foot.toFixed(2)}`);
  }
  for (let x = 220; x < 1380; x += 40) assert.ok(Math.abs(first.footAt(x) - footAt(x)) < 0.4, `the line's curve at ${x}: ${first.footAt(x).toFixed(2)}, drawn ${footAt(x).toFixed(2)}`);
  assert.ok(Math.abs(second.row - 640.6) < 0.4 && second.right < 710);
});

test('letters that touch a staff are music, not words; shapes at no one height are no line', () => {
  const made = blankPage(), staff = staffAt(made, 600, LEFT, RIGHT, SPACE);
  wordsAlong(made, () => staff.rows[4] + 4, 200, 1200);                         // standing just below the bottom line, touching it as notes do
  for (let k = 0; k < 40; k++) made.letter(200 + 30 * k, 1200 + ((k * 37) % 60), 8, 11);   // scattered marks
  const lines = findWordLines(made.page, WIDTH, HEIGHT, [{ ...staff, space: SPACE }], SPACE);
  assert.equal(lines.length, 0, `${lines.length} lines of words found where there are none`);
});

// Straight staves in two systems (nothing for the staff lines to put right), with a bent line of words between
// them: its feet at bend(x).
function pageWithBentWords(bend) {
  const made = blankPage(), staves = [];
  for (const top of [400, 620, 1300, 1520]) staves.push(staffAt(made, top, LEFT, RIGHT, SPACE));
  const standing = wordsAlong(made, bend, 300, 1000);
  return { made, staves, standing };
}

test('a line of words that bends is brought level, blended in among the staff lines, its own move fading out past its end', () => {
  const bend = x => 1000.4 + 4 * ((x - 650) / 350) ** 2 - 2, { made, staves } = pageWithBentWords(bend);
  const lines = findLines(made.page, WIDTH, HEIGHT, staves.map(staff => ({ rows: staff.rows.slice(), left: staff.left, right: staff.right })));
  const words = findWordLines(made.page, WIDTH, HEIGHT, lines.staves, SPACE);
  assert.equal(words.length, 1);
  const without = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds);
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds, () => {}, words);
  assert.equal(correction.stats.wordLinesUsed, 1);
  const row = words[0].row;
  for (let x = 320; x <= words[0].right; x += 30) {
    const after = bend(x) + correction.upDown(x, bend(x));
    assert.ok(Math.abs(after - row) < 0.3, `at ${x} the words' feet come out at ${after.toFixed(2)}, not on their row ${row.toFixed(2)}`);
  }
  // on the staff lines nothing changes; far past the line's end the words' move is gone; in between it is blended
  for (const x of [200, 650, 1300]) for (const staff of staves) for (const line of staff.rows) assert.ok(Math.abs(correction.upDown(x, line) - without.upDown(x, line)) < 0.05, `the staff line at ${line} moved at ${x}`);
  assert.ok(Math.abs(correction.upDown(1400, row) - without.upDown(1400, row)) < 0.05, 'far past its end the line of words moves nothing');
  const halfway = correction.upDown(650, (row + staves[1].rows[4]) / 2);
  assert.ok(halfway * (row - bend(650)) > 0 && Math.abs(halfway) < Math.abs(row - bend(650)), 'halfway to the staff above, part of the move');
  // a page without lines of words is corrected exactly as before
  for (const [x, y] of [[300, 300], [700, 1000], [1200, 1700]]) assert.equal(solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds, () => {}, []).upDown(x, y), without.upDown(x, y));
});

test('a line of words that wants to move far more than the staves around it say is not believed', () => {
  const { made, staves } = pageWithBentWords(x => 1000 + 40 * ((x - 650) / 350) ** 2);   // bent by over two staff spaces: misread, not paper
  const lines = findLines(made.page, WIDTH, HEIGHT, staves.map(staff => ({ rows: staff.rows.slice(), left: staff.left, right: staff.right })));
  const words = findWordLines(made.page, WIDTH, HEIGHT, lines.staves, SPACE);
  const said = [], correction = solveCorrection(WIDTH, HEIGHT, SPACE, lines.uprights, lines.staffReadings, lines.staffEnds, text => said.push(text), words);
  assert.equal(correction.stats.wordLinesUsed, 0);
  assert.ok(words.length === 0 || said.some(text => /strays/.test(text)), 'it is said why');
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
// A photo: gray paper and print from a made-up page, a little lighter than paper is in a photo.
function asPhoto(made, width, height) {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) { const value = 25 + Math.round(made.page[i] * 210 / 255); rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = value; rgba[4 * i + 3] = 255; }
  return { rgba, width, height };
}
// How far each line of words on a finished page rises or falls along its length, largest first.
function risesOf(page) {
  return findWordLines(page.buf, page.W, page.H, [], 2 * SPACE).map(line => {
    let low = Infinity, high = -Infinity; for (let x = line.left; x <= line.right; x += 4) { const y = line.footAt(x); low = Math.min(low, y); high = Math.max(high, y); }
    return high - low;
  }).sort((a, b) => b - a);
}

test('drawn from a photo, a title and instructions that sag where the staves do not come out level; with words: false they keep the sag', async () => {
  const W = 2400, H = 3200, made = blankPage(W, H), sag = (x, by) => by * (1 - ((x - 1200) / 1000) ** 2);
  wordsAlong(made, x => 300 + sag(x, 7), 300, 2100, { short: 22, tall: 32 });
  wordsAlong(made, x => 400 + sag(x, 6), 300, 2100, { short: 22, tall: 32 });
  for (const top of [700, 1000, 1500, 1800, 2300, 2600]) staffAt(made, top, 250, 2150, 2 * SPACE);
  const photo = asPhoto(made, W, H);
  const page = await throughTheEngine(photo), without = await throughTheEngine(photo, { words: false });
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  assert.ok(page.straightened && page.straightened.wordLinesUsed >= 2, `lines of words used: ${page.straightened && page.straightened.wordLinesUsed}`);
  assert.equal(without.straightened.wordLinesUsed, 0);
  const level = risesOf(page), sagging = risesOf(without);
  assert.ok(sagging.length >= 2 && sagging[1] > 4, `without the words the lines rise and fall by ${sagging.map(r => r.toFixed(1))}`);
  assert.ok(level.length >= 2 && level[0] < 1.5, `with them they still rise and fall by ${level.map(r => r.toFixed(1))}`);
});

test('a page of words and no staves is straightened by its lines of words alone', async () => {
  const W = 2400, H = 3200, made = blankPage(W, H), sag = (x, by) => by * (1 - ((x - 1200) / 1000) ** 2);
  for (let k = 0; k < 8; k++) wordsAlong(made, x => 500 + 250 * k + sag(x, 8 - k), 300, 2100, { short: 22, tall: 32 });
  const page = await throughTheEngine(asPhoto(made, W, H)), without = await throughTheEngine(asPhoto(made, W, H), { words: false });
  assert.equal(page.error, undefined, `the engine gave up: ${page.error}`);
  assert.ok(page.straightened && page.straightened.wordLinesUsed >= 6, `lines of words used: ${page.straightened && page.straightened.wordLinesUsed}`);
  assert.equal(without.straightened, null, 'with words: false nothing is straightened on a page without staves');
  const level = risesOf(page), sagging = risesOf(without);
  assert.ok(sagging[3] > 4, `without the words the lines rise and fall by ${sagging.map(r => r.toFixed(1))}`);
  assert.ok(level[0] < 1.5, `with them they still rise and fall by ${level.map(r => r.toFixed(1))}`);
});

test('a faint ripple along a line of small print is taken out, letters at its deepest included', () => {
  // the copyright lines of "All to Us" (Dec 23, 2026): bends twice up and twice down along one line, by up to 1.8 px
  const made = blankPage(), footAt = x => 600.4 + 1.8 * Math.sin(2 * Math.PI * x / 560);
  const standing = wordsAlong(made, footAt, 200, 1400);
  const lines = findWordLines(made.page, WIDTH, HEIGHT, [], SPACE);
  assert.equal(lines.length, 1);
  assert.ok(lines[0].feet.length >= 0.95 * standing.length, `${lines[0].feet.length} of ${standing.length} letters read`);
  const correction = solveCorrection(WIDTH, HEIGHT, SPACE, [], [], [], () => {}, lines);
  const after = standing.map(({ x, foot }) => foot + correction.upDown(x, foot)), middle = [...after].sort((a, b) => a - b)[after.length >> 1];
  after.forEach((foot, k) => assert.ok(Math.abs(foot - middle) < 0.5, `the letter at ${standing[k].x} is still ${(foot - middle).toFixed(2)} px off`));
});

test('letters that reach a little lower than the others do not bend a level line', () => {
  // syllables under the notes, far apart, one in three of them round letters whose feet reach 0.8 px lower
  const readings = []; for (let k = 0; k < 24; k++) readings.push({ x: 200 + 50 * k, y: 600 + (k % 3 === 0 ? 0.8 : 0) });
  const footAt = footCurve(readings, 195, 1355, SPACE);
  // (the level is a third of 0.8 px lower than the flat letters' feet; at the line's very ends one letter counts for more)
  for (let x = 195; x <= 1355; x += 5) { const most = x < 300 || x > 1250 ? 0.45 : 0.15; assert.ok(Math.abs(footAt(x) - 600.27) < most, `at ${x} the curve is ${(footAt(x) - 600.27).toFixed(2)} px off`); }
});
