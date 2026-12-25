// edge-marks.test.mjs: slivers left along the paper's edge are told from print (src/edge-marks.js). Made-up pictures.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { components } from '../src/pixel-passes.js';
import { marksAlongEdge, nextToLetter } from '../src/edge-marks.js';

const W = 200, H = 300;
// The paper stops at x = 20. boxes: [x, y, width, height] of each mark. Answers which of them are taken for the edge's.
function taken(boxes, paperFrom = 20) {
  const ink = new Uint8Array(W * H), beyond = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < paperFrom; x++) beyond[y * W + x] = 1;
  for (const [x0, y0, w, h] of boxes) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) ink[y * W + x] = 1;
  const marks = components(ink, W, H), found = marksAlongEdge(marks, beyond, W, H);
  return boxes.map(([x, y]) => found.includes(marks.lab[y * W + x]));
}

test('a sliver on the edge goes, short or tall', () => assert.deepEqual(taken([[21, 30, 2, 8], [22, 80, 2, 150]]), [true, true]));
test('print beside the edge, and a mark that reaches in from it, stay', () => {
  assert.deepEqual(taken([[26, 30, 4, 12], [20, 100, 30, 3], [60, 200, 10, 10]]), [false, false, false]);
});
test('with the paper reaching all sides there is no edge to go by', () => assert.deepEqual(taken([[0, 30, 2, 40]], 0), [false]));
test('the end of a word near the edge is told from a mark that stands alone', () => {
  // two letters and a bracket after them; a smudge alone; a smudge beside a tall barline; a strip of shade beside a clef
  const boxes = [[60, 50, 14, 20], [80, 50, 14, 20], [98, 48, 6, 26], [150, 150, 12, 18], [100, 180, 3, 110], [110, 230, 10, 16], [30, 20, 14, 60], [48, 10, 6, 110]];
  const ink = new Uint8Array(W * H);
  for (const [x0, y0, w, h] of boxes) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) ink[y * W + x] = 1;
  const marks = components(ink, W, H), is = ([x, y]) => nextToLetter(marks, marks.lab[y * W + x], new Set());
  assert.deepEqual([is(boxes[2]), is(boxes[3]), is(boxes[5]), is(boxes[7])], [true, false, false, false]);
});
