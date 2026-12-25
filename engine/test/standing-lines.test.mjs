// standing-lines.test.mjs — the upright lines of a page without staves (src/standing-lines.js): the sides of boxes and
// piano keys say which way is upright, and what was drawn leaning or bent does not. Made-up pages only.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { standingLines, stillStanding } from '../src/standing-lines.js';

const WIDTH = 1800, HEIGHT = 1350;
// White paper; upright(x, top, bottom, xAt) draws a stroke 4 pixels wide whose middle is at x + xAt(row).
function blankPage() {
  const page = new Uint8Array(WIDTH * HEIGHT).fill(255);
  const upright = (x, top, bottom, xAt = () => 0, wide = 4) => { for (let y = top; y < bottom; y++) { const left = Math.round(x + xAt(y) - wide / 2); for (let p = 0; p < wide; p++) page[y * WIDTH + left + p] = 0; } };
  return { page, upright };
}
const leaning = (lean, top) => y => lean * (y - top);
const PLACES = [[200, 100], [420, 100], [700, 500], [900, 500], [1300, 900], [1600, 900]];   // the sides of three boxes
const near = (lines, x) => lines.some(line => Math.abs(line.xs[0] - x) < 4);

test('the sides of boxes are found, with where each row of them is', () => {
  const { page, upright } = blankPage();
  for (const [x, top] of PLACES) upright(x, top, top + 200);
  const lines = standingLines(page, WIDTH, HEIGHT);
  assert.equal(lines.length, PLACES.length);
  for (const [x, top] of PLACES) {
    const line = lines.find(one => Math.abs(one.xs[0] - x) < 4);
    assert.ok(line && line.sure && !line.start, `the side at ${x}`);
    assert.ok(line.rows[0] === top && line.rows.length === 200, `it runs from row ${line.rows[0]} for ${line.rows.length}`);
  }
});

test('on a page flattened badly, leaning more and more toward one side, the sides are still found', () => {
  const { page, upright } = blankPage(), leanAt = x => -0.12 * x / WIDTH;
  for (const [x, top] of PLACES) upright(x, top, top + 200, leaning(leanAt(x), top));
  assert.equal(standingLines(page, WIDTH, HEIGHT).length, PLACES.length);
});

test('what was drawn leaning, a thick stroke, a letter\'s stroke and a bent line are left out', () => {
  const { page, upright } = blankPage();
  for (const [x, top] of PLACES) upright(x, top, top + 200);
  upright(500, 900, 1100, leaning(0.1, 900));                       // an arrow, a pencil
  upright(1100, 100, 300, () => 0, 14);                             // a title's stroke
  upright(1200, 100, 160);                                          // a tall letter
  upright(300, 600, 800, y => 12 * Math.sin((y - 600) / 200 * Math.PI));   // the outline of a finger
  const lines = standingLines(page, WIDTH, HEIGHT);
  assert.equal(lines.length, PLACES.length);
  for (const x of [500, 1100, 1200, 300]) assert.ok(!near(lines, x), `the stroke at ${x} was taken for a box's side`);
});

test('too few lines, or all of them in one part of the page, say nothing about the page', () => {
  const few = blankPage(); for (const [x, top] of PLACES.slice(0, 3)) few.upright(x, top, top + 200);
  assert.deepEqual(standingLines(few.page, WIDTH, HEIGHT), []);
  const together = blankPage(); for (const x of [200, 260, 320, 380, 440]) together.upright(x, 100, 300);
  assert.deepEqual(standingLines(together.page, WIDTH, HEIGHT), []);
});

test('once the page is laid straight, a line that leans, or bends at one end only, no longer counts', () => {
  const rows = Array.from({ length: 200 }, (_none, k) => 500 + k), line = xAt => ({ sure: true, start: false, rows, xs: rows.map((_row, k) => xAt(k)) });
  const side = line(() => 300), finger = line(k => (k < 185 ? 600 : 600 + (k - 185) / 2)), pencil = line(k => 900 + 0.04 * k);
  assert.deepEqual(stillStanding([side, finger, pencil]), [side]);
});
