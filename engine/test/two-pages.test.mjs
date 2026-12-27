// two-pages.test.mjs — when one photo is cut into two pages (detectLayout, src/score-engine.js): two pages of music side by side
// are, and one page with a striped pattern on either side of a gap is not. Made-up photos only, never real scans.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectLayout } from '../src/score-engine.js';

const WIDTH = 1600, HEIGHT = 1200;
// A wide photo of white paper with level lines on it: bands [x0, x1, the lines' heights].
function photoWith(bands) {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4).fill(255);
  for (const [x0, x1, heights] of bands) for (const y of heights) for (let t = 0; t < 2; t++) for (let x = x0; x < x1; x++) { const i = ((y + t) * WIDTH + x) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = 40; }
  return rgba;
}
const staves = Array.from({ length: 40 }, (_, line) => 120 + Math.floor(line / 5) * 125 + (line % 5) * 10);   // eight staves of five lines
const stripes = first => Array.from({ length: 34 }, (_, line) => first + line * 10);                          // one block of level stripes

test('two pages of music side by side are two pages', () => {
  assert.equal(detectLayout(photoWith([[110, 720, staves], [880, 1490, staves]]), WIDTH, HEIGHT).parts.length, 2);
});
test('a page with a striped pattern on either side of a gap is one page', () => {
  // (each stripe a little off the one before, as in a staircase, so that no five of them make a staff)
  const staircase = (first, x) => stripes(first).map((y, line) => [x + line * 6, x + 420 + line * 6, [y + (line % 3) * 3]]);
  assert.equal(detectLayout(photoWith([...staircase(700, 150), ...staircase(150, 850)]), WIDTH, HEIGHT).parts.length, 1);
});
